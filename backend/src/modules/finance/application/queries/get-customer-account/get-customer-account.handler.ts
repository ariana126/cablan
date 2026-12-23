import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  InvoiceAgreementReader,
  InvoiceAgreementRow,
} from '@finance/application/service/invoice-agreement.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import {
  ObligationSource,
  referencesOf,
  sameSource,
  SettledObligationRef,
  stillOwed,
} from '@finance/domain/value/account-amounts';
import { AccountEntry } from '@finance/domain/value/account-entry';
import { receiptFlags } from '@finance/domain/value/account-flags';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  invoiceObligationTitle,
  obligationTitle,
} from '@finance/domain/value/obligation';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { ReturnDecisionView } from '@finance/domain/value/return-decision';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  AccountDocuments,
  AccountObligationRow,
  accountObligations,
} from '../account-obligations';
import {
  bouncedChequeFlagOf,
  customerNameOf,
  standingOf,
} from '../account-standing';
import { customerStatement } from '../account-statement';
import {
  AccountEntryReading,
  AccountObligationReading,
  CustomerAccountDetail,
  ObligationReference,
  ReceiptReading,
} from '../customer-account.read-model';
import { receiptReference } from '../receipt-references';
import {
  proformasOfCases,
  returnReadings,
  SalesReturns,
  withTermsInForce,
} from '../sales-returns';
import { GetCustomerAccountQuery } from './get-customer-account.query';

/**
 * One customer's account page (area 4, the contract's
 * `GET /finance/customer-account`): known when a pro-forma (any status) or
 * a receipt of it, or (area 3b) an invoice of it with terms in force, is
 * dated on or after the start date, or (area 7) a sales return names it, or
 * an invoice with no terms does, or it has an account record — else
 * `CustomerAccountNotFound`. Reads the pro-formas, the customer's receipts,
 * its invoices with an unlinked part (area 8, for the statement), the
 * account, the invoices with terms and those the account names (one read,
 * none when there are none), every account's active settlements on the
 * documents concerned, their obligations, then — only when needed — the
 * receipts it uses that the sales data no longer holds as the
 * customer's (by reference) and the invoices naming its obligations.
 * Reading never writes.
 */
@QueryHandler(GetCustomerAccountQuery)
export class GetCustomerAccountHandler implements IQueryHandler<GetCustomerAccountQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountReader,
    private readonly settlements: ObligationSettlements,
    private readonly obligations: ProformaObligationReader,
    private readonly agreements: InvoiceAgreementReader,
    private readonly statuses: ProformaStatusReader,
    private readonly returnDecisions: ReturnDecisionReader,
    private readonly clock: Clock,
  ) {}

  async execute(
    query: GetCustomerAccountQuery,
  ): Promise<CustomerAccountDetail> {
    const code = query.detailCode;
    const start = this.startDates.current();
    const allProformas = await this.salesDocuments.proformasSince(start);
    const proformas = allProformas.filter((proforma) =>
      start.includes(proforma.date),
    );
    const answered = await this.salesDocuments.receiptsOfCustomer(code, start);
    const receipts = answered.filter(
      (receipt) =>
        receipt.customer.detailCode === code && start.includes(receipt.date),
    );
    const unlinked = await this.unlinkedInvoicesOf(code, start);
    const stored = await this.accounts.find(code);
    const own = proformas.filter(
      (proforma) => proforma.customer?.detailCode === code,
    );
    const account = stored ?? CustomerAccount.opened(code);
    const settledByAccount = account
      .activeSettlements()
      .flatMap((settlement) =>
        settlement.obligation === null ? [] : [settlement.obligation],
      );
    const parts = await this.salesDocuments.returnsSince(start);
    const decisions = await this.decisionsInForce(account);
    // Which cases are the account's depends on nothing they owe.
    const cases = new SalesReturns({
      start,
      parts,
      decisions,
      obligations: [],
      settlements: [],
    }).ofAccount(code);
    const named = [
      ...settledByAccount,
      ...account
        .entries()
        .flatMap((entry) =>
          entry.obligation === null ? [] : [entry.obligation],
        ),
    ].map((ref) => ref.source);
    const returned = parts.filter(
      (part) => start.includes(part.date) && part.customer?.detailCode === code,
    );
    const { agreements, invoices } = await this.invoicesConcerned(named, start);
    const ownInvoices = agreements.filter(
      ({ reference, terms }) =>
        terms !== null &&
        invoices.some(
          (invoice) =>
            invoice.reference === reference &&
            invoice.customer?.detailCode === code,
        ),
    );
    const known =
      stored !== null ||
      receipts.length > 0 ||
      own.length > 0 ||
      ownInvoices.length > 0 ||
      returned.length > 0 ||
      unlinked.length > 0;
    if (!known) throw new CustomerAccountNotFound(code);
    const proformaReferences = [
      ...new Set([
        ...own.map((proforma) => proforma.reference),
        ...referencesOf('proforma', named),
        ...proformasOfCases(cases),
      ]),
    ];
    const settlements = await this.settlements.activeOn([
      ...proformaReferences.map((reference) => ({
        document: 'proforma' as const,
        reference,
      })),
      ...agreements.map(({ reference }) => ({
        document: 'invoice' as const,
        reference,
      })),
    ]);
    const settledAll = SettledObligations.of(settlements);
    const rows = accountObligations(
      await this.obligations.obligationsOf(proformaReferences),
      agreements,
    );
    const elsewhere = await this.receiptsElsewhere(account, receipts);
    const receiptsRead = [...receipts, ...elsewhere];
    const documents = new AccountDocuments(proformas, invoices);
    const convertedNumbers = await this.convertedInvoiceNumbers(rows, start);
    const names = new ObligationNames(documents, rows, convertedNumbers);
    const invoiceNumberOf = (reference: string) =>
      documents.numberOf({ document: 'invoice', reference }) ??
      convertedNumbers.get(reference) ??
      null;
    const returns = new SalesReturns({
      start,
      parts,
      decisions,
      obligations: rows,
      settlements,
    });
    const salesReturnOf = (decisionId: string | null | undefined) => {
      const decision = account
        .returnDecisions()
        .find((each) => each.id === decisionId);
      return decision === undefined
        ? null
        : returns.referenceOf(decision, invoiceNumberOf);
    };
    const standing = standingOf(
      {
        documents,
        receipts,
        account,
        obligations: rows,
        settlements,
        returns: cases.flatMap((each) => returns.flagsOf(each)),
      },
      customerNameOf(code, receipts, [
        ...proformas,
        ...invoices,
        ...returned,
        ...unlinked,
      ]),
    );
    const isCustomers = (row: AccountObligationRow) =>
      documents.customerOf(row.source) === code;
    const isSettledHere = (row: AccountObligationRow) =>
      settledByAccount.some(
        (ref) =>
          sameSource(ref.source, row.source) &&
          ref.obligationId === row.obligationId,
      );
    const readingOf = (row: AccountObligationRow): AccountObligationReading => {
      const settled = settledAll.settledOn(row.obligationId);
      const released = settledAll.releasedOn(row.obligationId);
      return {
        ...names.of(row),
        amount: row.amount,
        dueDate: row.dueDate,
        methods: row.methods,
        settled: settled - released,
        released,
        stillOwed: stillOwed(row.amount, settled),
      };
    };
    const withTerms = withTermsInForce(agreements);
    return {
      ...standing,
      version: account.version(),
      openingCredit: account.openingCredit(),
      receipts: receiptsOf(account, receipts, elsewhere),
      obligations: rows
        .filter(
          (row) =>
            (row.active && row.kind === 'firm' && isCustomers(row)) ||
            isSettledHere(row),
        )
        .map((row) => readingOf(row))
        .toSorted(byObligationOrder(rows)),
      statement: customerStatement(
        rows
          .filter(
            (row) => row.active && (isCustomers(row) || isSettledHere(row)),
          )
          .map((row) => ({
            ...readingOf(row),
            kind: row.kind,
            counted: isCustomers(row),
          }))
          .toSorted(byObligationOrder(rows)),
        unlinked.filter(({ reference }) => !withTerms.has(reference)),
        CalendarDate.inTehranOf(this.clock.now()),
      ),
      settlements: account
        .activeSettlements()
        .toSorted((left, right) => right.version - left.version)
        .map((settlement) => ({
          id: settlement.id,
          kind: settlement.kind,
          amount: settlement.amount,
          at: settlement.at,
          by: settlement.by.name,
          receipt:
            settlement.receiptReference === null
              ? null
              : receiptReference(settlement.receiptReference, receiptsRead),
          obligation:
            settlement.obligation === null
              ? null
              : names.ofRef(settlement.obligation),
          salesReturn: salesReturnOf(settlement.returnDecisionId),
        })),
      returns: returnReadings(returns, cases, {
        documents,
        records:
          proformasOfCases(cases).length === 0
            ? []
            : await this.statuses.currentStatuses(),
        withTerms,
        bounceOf: (reference) =>
          bounceOf(
            receiptsRead.find((receipt) => receipt.reference === reference) ??
              null,
          ),
        invoiceNumberOf,
      }),
      history: account
        .entries()
        .map((entry, index) => ({ entry, index }))
        .toSorted(
          (left, right) =>
            right.entry.version - left.entry.version ||
            right.index - left.index,
        )
        .map(({ entry }) => ({
          action: entry.action,
          by: entry.by.name,
          at: entry.at,
          reason: entry.reason,
          amount: entry.amount,
          receipt:
            entry.receiptReference === null
              ? null
              : receiptReference(entry.receiptReference, receiptsRead),
          obligation:
            entry.obligation === null ? null : names.ofRef(entry.obligation),
          salesReturn: salesReturnOf(entry.returnDecisionId),
          proforma: proformaOf(entry, documents),
        })),
    };
  }

  /** (Area 8) the customer's invoices with a part no pro-forma stands behind, terms or none. */
  private async unlinkedInvoicesOf(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const answered = await this.salesDocuments.invoicesWithoutProformaOf(
      detailCode,
      start,
    );
    return answered.filter(
      (invoice) =>
        invoice.customer?.detailCode === detailCode &&
        invoice.amount > 0n &&
        start.includes(invoice.date),
    );
  }

  /** (Area 7) the decisions in force: the account's as it was read, then the other accounts'. */
  private async decisionsInForce(
    account: CustomerAccount,
  ): Promise<ReturnDecisionView[]> {
    const others = await this.returnDecisions.inForce();
    return [
      ...account.returnDecisions().filter((decision) => decision.inForce),
      ...others.filter(
        (decision) => decision.detailCode !== account.detailCode(),
      ),
    ];
  }

  /** The receipts the account names that the sales data no longer holds as the customer's, read by reference (whatever their customer or date). */
  private async receiptsElsewhere(
    account: CustomerAccount,
    receipts: readonly Receipt[],
  ): Promise<Receipt[]> {
    const named = new Set([
      ...account
        .settlements()
        .flatMap((settlement) =>
          settlement.receiptReference === null
            ? []
            : [settlement.receiptReference],
        ),
      ...account.setAsides().map((setAside) => setAside.receiptReference),
      ...account
        .entries()
        .flatMap((entry) =>
          entry.receiptReference === null ? [] : [entry.receiptReference],
        ),
    ]);
    const missing = [...named].filter(
      (reference) =>
        !receipts.some((receipt) => receipt.reference === reference),
    );
    if (missing.length === 0) return [];
    return this.salesDocuments.receiptsByReferences(missing);
  }

  /** (Area 3b) the agreements with terms in force and those the account names, with their invoices in the sales data now, from the start date on. */
  private async invoicesConcerned(
    named: readonly ObligationSource[],
    start: FinanceStartDate,
  ): Promise<{
    agreements: InvoiceAgreementRow[];
    invoices: UnlinkedInvoice[];
  }> {
    const withTerms = await this.agreements.withTerms();
    const others = referencesOf('invoice', named).filter(
      (reference) => !withTerms.some((row) => row.reference === reference),
    );
    const agreements = [...withTerms, ...(await this.agreements.of(others))];
    const references = [
      ...withTerms.map((agreement) => agreement.reference),
      ...others,
    ];
    if (references.length === 0) return { agreements, invoices: [] };
    const answered = await this.salesDocuments.invoicesByReferences(
      references,
      start,
    );
    return {
      agreements,
      invoices: answered.filter((invoice) => start.includes(invoice.date)),
    };
  }

  /** The numbers of the invoices whose conversion made an obligation — one read, only when one did. */
  private async convertedInvoiceNumbers(
    rows: readonly AccountObligationRow[],
    start: FinanceStartDate,
  ): Promise<ReadonlyMap<string, string>> {
    if (rows.every((row) => row.convertedInvoice === null)) return new Map();
    const invoices = await this.salesDocuments.invoicesLinkedSince(start);
    return new Map(
      invoices.map((invoice) => [invoice.reference, invoice.number]),
    );
  }
}

/** (Area 7b) the pro-forma whose payments the entry frees, or whose release it makes or undoes. */
function proformaOf(
  { action, proformaReference, obligation }: AccountEntry,
  documents: AccountDocuments,
): AccountEntryReading['proforma'] {
  if (action !== 'free-proforma' && action !== 'undo-release') return null;
  const reference = proformaReference ?? obligation?.source.reference;
  return reference === undefined
    ? null
    : {
        reference,
        number: documents.numberOf({ document: 'proforma', reference }),
      };
}

/** Names obligations as references read them: their document's number now and the title with its invoice's. */
class ObligationNames {
  constructor(
    private readonly documents: AccountDocuments,
    private readonly rows: readonly AccountObligationRow[],
    /** Those converted on a pro-forma. */
    private readonly invoiceNumbers: ReadonlyMap<string, string>,
  ) {}

  of(row: AccountObligationRow): ObligationReference {
    return this.named(row, this.titleOf(row));
  }

  ofRef(ref: SettledObligationRef): ObligationReference {
    const row = this.rows.find(
      (each) =>
        sameSource(each.source, ref.source) &&
        each.obligationId === ref.obligationId,
    );
    return row === undefined ? this.named(ref, ref.obligationId) : this.of(row);
  }

  private named(
    { source, obligationId }: SettledObligationRef,
    title: string,
  ): ObligationReference {
    const number = this.documents.numberOf(source);
    const invoice = source.document === 'invoice';
    return {
      proformaReference: invoice ? null : source.reference,
      proformaNumber: invoice ? null : number,
      invoiceReference: invoice ? source.reference : null,
      invoiceNumber: invoice ? number : null,
      obligationId,
      title,
    };
  }

  private titleOf({
    source,
    termTitle,
    convertedInvoice,
  }: AccountObligationRow): string {
    if (source.document === 'invoice') {
      return invoiceObligationTitle(termTitle, {
        reference: source.reference,
        number: this.documents.numberOf(source),
      });
    }
    return obligationTitle(
      termTitle,
      convertedInvoice === null
        ? null
        : (this.invoiceNumbers.get(convertedInvoice) ?? null),
    );
  }
}

/** The receipts of the page: the customer's, then those it uses held elsewhere, then those the sales data no longer holds. */
function receiptsOf(
  account: CustomerAccount,
  receipts: readonly Receipt[],
  elsewhere: readonly Receipt[],
): ReceiptReading[] {
  const used = new Set([
    ...account
      .activeSettlements()
      .flatMap((settlement) =>
        settlement.receiptReference === null
          ? []
          : [settlement.receiptReference],
      ),
    ...account
      .setAsides()
      .filter((setAside) => setAside.inForce)
      .map((setAside) => setAside.receiptReference),
  ]);
  const held = receipts.map((receipt) =>
    receiptReading(account, receipt, true),
  );
  const moved = elsewhere
    .filter((receipt) => used.has(receipt.reference))
    .map((receipt) => receiptReading(account, receipt, false));
  const gone = [...used]
    .filter(
      (reference) =>
        !receipts.some((receipt) => receipt.reference === reference) &&
        !elsewhere.some((receipt) => receipt.reference === reference),
    )
    .toSorted((left, right) => left.localeCompare(right, 'en'))
    .map((reference) => goneReading(account, reference));
  return [...[...held, ...moved].toSorted(byReceiptOrder), ...gone];
}

function receiptReading(
  account: CustomerAccount,
  receipt: Receipt,
  customers: boolean,
): ReceiptReading {
  const amounts = account.receiptAmounts(
    receipt.reference,
    customers ? receipt.amount : null,
    bounceOf(receipt) !== null,
  );
  // A cheque now another customer's is not this account's to decide on.
  const bouncedCheque = customers
    ? bouncedChequeFlagOf(account, receipt)
    : null;
  const setAside = setAsideOf(account, receipt.reference);
  const open = customers && setAside === null;
  return {
    reference: receipt.reference,
    kind: receipt.kind,
    inNosa: true,
    date: receipt.date,
    voucherNumber: receipt.voucherNumber,
    description: receipt.description,
    cheque: receipt.cheque,
    amount: receipt.amount,
    allocated: amounts.allocated,
    toCredit: amounts.toCredit,
    unallocated: amounts.unallocated,
    setAside,
    flags: receiptFlags(customers ? receipt : null, amounts, bouncedCheque),
    canAllocate: open && amounts.unallocated > 0n,
    canMoveToCredit: open && amounts.unallocated > 0n,
    canSetAside: open && amounts.allocated + amounts.toCredit === 0n,
    canBringBack: setAside !== null,
    canReturnToUnpaid: bouncedCheque !== null,
    canAwaitCollection: bouncedCheque === 'bounced-cheque',
  };
}

function goneReading(
  account: CustomerAccount,
  reference: string,
): ReceiptReading {
  const amounts = account.receiptAmounts(reference, null, false);
  const setAside = setAsideOf(account, reference);
  return {
    reference,
    kind: null,
    inNosa: false,
    date: null,
    voucherNumber: null,
    description: null,
    cheque: null,
    amount: null,
    allocated: amounts.allocated,
    toCredit: amounts.toCredit,
    unallocated: amounts.unallocated,
    setAside,
    flags: receiptFlags(null, amounts, null),
    canAllocate: false,
    canMoveToCredit: false,
    canSetAside: false,
    canBringBack: setAside !== null,
    canReturnToUnpaid: false,
    canAwaitCollection: false,
  };
}

function setAsideOf(
  account: CustomerAccount,
  reference: string,
): ReceiptReading['setAside'] {
  const setAside = account.setAsideOf(reference);
  return setAside === null
    ? null
    : {
        by: setAside.setAside.by.name,
        at: setAside.setAside.at,
        reason: setAside.setAside.reason,
      };
}

/** By date (newest first), voucher number (highest first), the voucher's line, then cheque number. */
function byReceiptOrder(left: ReceiptReading, right: ReceiptReading): number {
  const leftDate = left.date!.asString();
  const rightDate = right.date!.asString();
  if (leftDate !== rightDate) return leftDate < rightDate ? 1 : -1;
  const vouchers = numeric(right.voucherNumber ?? '', left.voucherNumber ?? '');
  if (vouchers !== 0) return vouchers;
  if ((left.cheque === null) !== (right.cheque === null)) {
    return left.cheque === null ? -1 : 1;
  }
  return (
    numeric(left.cheque?.number ?? '', right.cheque?.number ?? '') ||
    numeric(left.reference, right.reference)
  );
}

/** By due date, then document number (none last), then the record's reading order. */
function byObligationOrder(rows: readonly AccountObligationRow[]) {
  const position = (obligation: AccountObligationReading) =>
    rows.find((row) => row.obligationId === obligation.obligationId)
      ?.position ?? 0;
  return (left: AccountObligationReading, right: AccountObligationReading) => {
    if (left.dueDate.isBefore(right.dueDate)) return -1;
    if (left.dueDate.isAfter(right.dueDate)) return 1;
    const leftNumber = left.proformaNumber ?? left.invoiceNumber;
    const rightNumber = right.proformaNumber ?? right.invoiceNumber;
    if (leftNumber !== rightNumber) {
      if (leftNumber === null) return 1;
      if (rightNumber === null) return -1;
      return numeric(leftNumber, rightNumber);
    }
    return position(left) - position(right);
  };
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
