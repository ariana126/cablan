import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  ProformaObligationReader,
  ProformaObligationRow,
} from '@finance/application/service/proforma-obligation.reader';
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
  SettledObligationRef,
  stillOwed,
} from '@finance/domain/value/account-amounts';
import { receiptFlags } from '@finance/domain/value/account-flags';
import { obligationTitle } from '@finance/domain/value/obligation';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  bouncedChequeFlagOf,
  customerNameOf,
  customerNow,
  standingOf,
} from '../account-standing';
import {
  AccountObligationReading,
  CustomerAccountDetail,
  ObligationReference,
  ReceiptReading,
} from '../customer-account.read-model';
import { receiptReference } from '../receipt-references';
import { GetCustomerAccountQuery } from './get-customer-account.query';

/**
 * One customer's account page (area 4, the contract's
 * `GET /finance/customer-account`): known when a pro-forma (any status) or
 * a receipt of it is dated on or after the start date, or it has an account
 * record — else `CustomerAccountNotFound`. Reads the pro-formas, the
 * customer's receipts, the account, every account's active settlements on
 * the pro-formas concerned, their obligations, then — only when needed —
 * the receipts it uses that the sales data no longer holds as the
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
    const stored = await this.accounts.find(code);
    const own = proformas.filter(
      (proforma) => proforma.customer?.detailCode === code,
    );
    if (stored === null && receipts.length === 0 && own.length === 0) {
      throw new CustomerAccountNotFound(code);
    }
    const account = stored ?? CustomerAccount.opened(code);
    const settledByAccount = account
      .activeSettlements()
      .flatMap((settlement) =>
        settlement.obligation === null ? [] : [settlement.obligation],
      );
    const references = [
      ...new Set([
        ...own.map((proforma) => proforma.reference),
        ...settledByAccount.map((ref) => ref.proformaReference),
        ...account
          .entries()
          .flatMap((entry) =>
            entry.obligation === null
              ? []
              : [entry.obligation.proformaReference],
          ),
      ]),
    ];
    const settlements = await this.settlements.activeOn(references);
    const settledAll = SettledObligations.of(settlements);
    const rows = await this.obligations.obligationsOf(references);
    const elsewhere = await this.receiptsElsewhere(account, receipts);
    const known = [...receipts, ...elsewhere];
    const names = new ObligationNames(
      proformas,
      rows,
      await this.invoiceNumbers(rows, start),
    );
    const standing = standingOf(
      { proformas, receipts, account, obligations: rows, settlements },
      customerNameOf(code, receipts, proformas),
    );
    return {
      ...standing,
      version: account.version(),
      openingCredit: account.openingCredit(),
      receipts: receiptsOf(account, receipts, elsewhere),
      obligations: rows
        .filter(
          (row) =>
            (row.active &&
              row.kind === 'firm' &&
              customerNow(proformas, row.proformaReference) === code) ||
            settledByAccount.some(
              (ref) =>
                ref.proformaReference === row.proformaReference &&
                ref.obligationId === row.obligationId,
            ),
        )
        .map((row) => {
          const settled = settledAll.settledOn(row.obligationId);
          return {
            ...names.of(row),
            amount: row.amount,
            dueDate: row.dueDate,
            methods: row.methods,
            settled,
            stillOwed: stillOwed(row.amount, settled),
          };
        })
        .toSorted(byObligationOrder(rows)),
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
              : receiptReference(settlement.receiptReference, known),
          obligation:
            settlement.obligation === null
              ? null
              : names.ofRef(settlement.obligation),
        })),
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
              : receiptReference(entry.receiptReference, known),
          obligation:
            entry.obligation === null ? null : names.ofRef(entry.obligation),
        })),
    };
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

  /** The numbers of the invoices the obligations came from — one read, only when one did. */
  private async invoiceNumbers(
    rows: readonly ProformaObligationRow[],
    start: Parameters<SalesDocuments['invoicesLinkedSince']>[0],
  ): Promise<ReadonlyMap<string, string>> {
    if (rows.every((row) => row.invoiceReference === null)) return new Map();
    const invoices = await this.salesDocuments.invoicesLinkedSince(start);
    return new Map(
      invoices.map((invoice) => [invoice.reference, invoice.number]),
    );
  }
}

/** Names obligations as references read them: the pro-forma's number now and the title with its invoice's number. */
class ObligationNames {
  constructor(
    private readonly proformas: readonly ProformaSummary[],
    private readonly rows: readonly ProformaObligationRow[],
    private readonly invoiceNumbers: ReadonlyMap<string, string>,
  ) {}

  of(row: ProformaObligationRow): ObligationReference {
    return {
      proformaReference: row.proformaReference,
      proformaNumber: this.numberOf(row.proformaReference),
      obligationId: row.obligationId,
      title: obligationTitle(
        row.termTitle,
        row.invoiceReference === null
          ? null
          : (this.invoiceNumbers.get(row.invoiceReference) ?? null),
      ),
    };
  }

  ofRef(ref: SettledObligationRef): ObligationReference {
    const row = this.rows.find(
      (each) =>
        each.proformaReference === ref.proformaReference &&
        each.obligationId === ref.obligationId,
    );
    return row === undefined
      ? {
          proformaReference: ref.proformaReference,
          proformaNumber: this.numberOf(ref.proformaReference),
          obligationId: ref.obligationId,
          title: ref.obligationId,
        }
      : this.of(row);
  }

  private numberOf(proformaReference: string): string | null {
    return (
      this.proformas.find(
        (proforma) => proforma.reference === proformaReference,
      )?.number ?? null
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

/** By due date, then pro-forma number, then the record's reading order. */
function byObligationOrder(rows: readonly ProformaObligationRow[]) {
  const position = (obligation: AccountObligationReading) =>
    rows.find((row) => row.obligationId === obligation.obligationId)
      ?.position ?? 0;
  return (left: AccountObligationReading, right: AccountObligationReading) => {
    if (left.dueDate.isBefore(right.dueDate)) return -1;
    if (left.dueDate.isAfter(right.dueDate)) return 1;
    if (left.proformaNumber !== right.proformaNumber) {
      if (left.proformaNumber === null) return 1;
      if (right.proformaNumber === null) return -1;
      return numeric(left.proformaNumber, right.proformaNumber);
    }
    return position(left) - position(right);
  };
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
