import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  InvoiceAgreementReader,
  InvoiceAgreementRow,
} from '@finance/application/service/invoice-agreement.reader';
import {
  ProformaObligationReader,
  ProformaObligationRow,
} from '@finance/application/service/proforma-obligation.reader';
import {
  ProformaStatusReader,
  ProformaStatusRow,
} from '@finance/application/service/proforma-status.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import {
  ObligationSource,
  stillOwed,
} from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { invoiceTermsFlags } from '@finance/domain/value/invoice-flags';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { obligationTitle } from '@finance/domain/value/obligation';
import { PlanPeriod, planPeriods } from '@finance/domain/value/plan-periods';
import {
  invoiceFlags,
  settlementFlags,
} from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { documentReturnFlags } from '@finance/domain/value/return-flags';
import { ReturnPart } from '@finance/domain/value/return-part';
import {
  HeldByReturn,
  planAmounts,
  PlanCustomer,
  PlanEntry,
  PlanInvoice,
  PlanProforma,
  PlanReceipt,
  salesPlan,
} from '@finance/domain/value/sales-plan';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { accountObligations } from '../account-obligations';
import { bouncedChequeFlagOf } from '../account-standing';
import { activeSettlementsOf } from '../list-customer-accounts/list-customer-accounts.handler';
import { SalesPlan } from '../sales-plan.read-model';
import { invoiceOfCase, SalesReturns } from '../sales-returns';
import { GetSalesPlanQuery } from './get-sales-plan.query';

/** Every source of the plan, each read once, the sales data's from the start date on. */
interface PlanSources {
  readonly proformas: readonly ProformaSummary[];
  readonly invoices: readonly LinkedInvoice[];
  readonly receipts: readonly Receipt[];
  readonly unlinked: readonly UnlinkedInvoice[];
  /** The invoices with terms in force that are not among `unlinked`. */
  readonly elsewhere: readonly UnlinkedInvoice[];
  readonly agreements: readonly InvoiceAgreementRow[];
  readonly records: readonly ProformaStatusRow[];
  readonly accounts: readonly CustomerAccount[];
  readonly obligations: readonly ProformaObligationRow[];
  /** (Area 7) every sales return. */
  readonly returns: readonly ReturnPart[];
}

/**
 * «تراز فروش» (area 6): each source read once — five reads of the sales
 * data, in parallel, then finance's own records — and `salesPlan` deciding
 * what counts and what is left out. A record whose pro-forma the sales data
 * no longer holds from the start date on is asked for too, and so is what an
 * account used of a receipt no longer held as its customer's. An invoice
 * with terms in force that the unlinked read did not answer is asked for by
 * reference, all of them in one more read (area 3b). A customer
 * narrows everything but the choice of customers, before the range is
 * chosen. Reading never writes. `SalesDataUnavailable` propagates.
 */
@QueryHandler(GetSalesPlanQuery)
export class GetSalesPlanHandler implements IQueryHandler<GetSalesPlanQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusReader,
    private readonly obligations: ProformaObligationReader,
    private readonly accounts: CustomerAccountReader,
    private readonly agreements: InvoiceAgreementReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetSalesPlanQuery): Promise<SalesPlan> {
    const today = CalendarDate.inTehranOf(this.clock.now());
    const sources = await this.read();
    const customerOf = customersByCode(sources);
    const heldBy = obligationsHeldByReturns(sources, this.startDates.current());
    const all = salesPlan({
      today,
      proformas: planProformas(sources, customerOf, heldBy),
      invoices: planInvoices(sources, customerOf, heldBy),
      receipts: planReceipts(sources, customerOf),
    });

    const asked = (detailCode: string | undefined) =>
      query.detailCode === null || detailCode === query.detailCode;
    const entries = all.entries.filter((entry) =>
      asked(entry.customer?.detailCode),
    );
    const termed = new Set(
      sources.agreements.map(({ reference }) => reference),
    );
    const allWithoutTerms = sources.unlinked.filter(
      ({ reference }) => !termed.has(reference),
    );
    const withoutTerms = allWithoutTerms.filter((invoice) =>
      asked(invoice.customer?.detailCode),
    );
    const accounts = sources.accounts.filter((account) =>
      asked(account.detailCode()),
    );

    const dataUntil = entries.at(-1)?.date ?? null;
    const periods = planPeriods(query.by, query, today, dataUntil);
    const range = { from: periods[0].from, to: periods.at(-1)!.to };
    const inRange = entriesWithin(range, entries);
    return {
      by: query.by,
      ...range,
      dataUntil,
      rows: periods.map((period) => ({
        ...period,
        ...planAmounts(entriesWithin(period, inRange)),
      })),
      totals: planAmounts(inRange),
      entries: inRange,
      decisions: all.decisions.filter((decision) =>
        asked(decision.customer?.detailCode),
      ),
      waiting: {
        unallocated: planAmounts(entries).unallocated,
        credit: sum(accounts.map((account) => account.creditBalance())),
      },
      invoicesWithoutTerms: {
        count: withoutTerms.length,
        amount: sum(withoutTerms.map((invoice) => invoice.amount)),
      },
      customers: choicesOf(
        [
          ...[...all.entries, ...all.decisions, ...allWithoutTerms].flatMap(
            ({ customer }) => (customer === null ? [] : [customer.detailCode]),
          ),
          ...sources.accounts
            .filter((account) => account.creditBalance() !== 0n)
            .map((account) => account.detailCode()),
        ],
        customerOf,
      ),
    };
  }

  private async read(): Promise<PlanSources> {
    const start = this.startDates.current();
    const [proformas, invoices, receipts, answered, returns] =
      await Promise.all([
        this.salesDocuments.proformasSince(start),
        this.salesDocuments.invoicesLinkedSince(start),
        this.salesDocuments.receiptsSince(start),
        this.salesDocuments.invoicesWithoutProformaSince(start),
        this.salesDocuments.returnsSince(start),
      ]);
    const unlinked = answered.filter(
      (invoice) => start.includes(invoice.date) && invoice.amount > 0n,
    );
    const records = await this.statuses.currentStatuses();
    const accounts = await this.accounts.all();
    const agreements = await this.agreements.withTerms();
    const read = new Set(unlinked.map(({ reference }) => reference));
    const missing = agreements
      .map(({ reference }) => reference)
      .filter((reference) => !read.has(reference));
    const elsewhere =
      missing.length === 0
        ? []
        : await this.salesDocuments.invoicesByReferences(missing, start);
    const references = new Set(
      [...proformas, ...records].map(({ reference }) => reference),
    );
    return {
      proformas: proformas.filter(({ date }) => start.includes(date)),
      invoices,
      receipts: receipts.filter(({ date }) => start.includes(date)),
      unlinked,
      elsewhere: elsewhere.filter(({ date }) => start.includes(date)),
      agreements,
      records,
      accounts,
      obligations: await this.obligations.obligationsOf([...references]),
      returns,
    };
  }
}

/** Names a customer by its detail code, alike wherever it shows: as the sales data names it now, `null` when it names it nowhere. */
type CustomerOf = (detailCode: string) => PlanCustomer;

function customersByCode(sources: PlanSources): CustomerOf {
  const names = new Map<string, string>();
  for (const { customer } of [
    ...sources.receipts,
    ...sources.proformas,
    ...sources.unlinked,
    ...sources.elsewhere,
  ]) {
    if (customer !== null && !names.has(customer.detailCode)) {
      names.set(customer.detailCode, customer.name);
    }
  }
  return (detailCode) => ({ detailCode, name: names.get(detailCode) ?? null });
}

/** The return an active obligation waits on (area 7), by its id. */
type HeldBy = (obligationId: string) => HeldByReturn | null;

/** The obligations of each invoice with an undecided return, or one decided unlike the sales data now; undecided wins on an invoice with both. */
function obligationsHeldByReturns(
  sources: PlanSources,
  start: FinanceStartDate,
): HeldBy {
  const returns = new SalesReturns({
    start,
    parts: sources.returns,
    decisions: sources.accounts.flatMap((account) =>
      account.returnDecisions().filter((decision) => decision.inForce),
    ),
    obligations: accountObligations(sources.obligations, sources.agreements),
    settlements: sources.accounts.flatMap((account) =>
      activeSettlementsOf(account),
    ),
  });
  const numbers = new Map(
    [...sources.invoices, ...sources.unlinked, ...sources.elsewhere].map(
      ({ reference, number }) => [reference, number],
    ),
  );
  const held = new Map<string, HeldByReturn>();
  for (const returned of returns.cases) {
    const invoiceReference = invoiceOfCase(returned);
    const kind = documentReturnFlags(returns.flagsOf(returned)).at(0);
    if (kind === undefined || invoiceReference === null) continue;
    const invoiceNumber =
      returned.part?.invoice?.number ?? numbers.get(invoiceReference) ?? null;
    for (const { id } of returns.owingOf(returned)) {
      if (kind === 'return-mismatch' && held.has(id)) continue;
      held.set(id, { kind, invoiceReference, invoiceNumber });
    }
  }
  return (obligationId) => held.get(obligationId) ?? null;
}

/** Every pro-forma held, then each record whose pro-forma is not. */
function planProformas(
  sources: PlanSources,
  customerOf: CustomerOf,
  heldBy: HeldBy,
): PlanProforma[] {
  const records = new Map(sources.records.map((row) => [row.reference, row]));
  const linked = groupedBy(
    sources.invoices,
    (invoice) => invoice.proformaReference,
  );
  const invoiceNumbers = new Map(
    sources.invoices.map((invoice) => [invoice.reference, invoice.number]),
  );
  const settledOf = settledOn('proforma', sources.accounts);
  const active = groupedBy(
    sources.obligations.filter((row) => row.active),
    (row) => row.proformaReference,
  );
  const obligationsOf = (reference: string) =>
    (active.get(reference) ?? []).map((row) => ({
      title: obligationTitle(
        row.termTitle,
        row.invoiceReference === null
          ? null
          : (invoiceNumbers.get(row.invoiceReference) ?? null),
      ),
      kind: row.kind,
      dueDate: row.dueDate,
      stillOwed: stillOwed(
        row.amount,
        settledOf(reference).settledOn(row.obligationId),
      ),
      heldByReturn: heldBy(row.obligationId),
    }));

  const held = sources.proformas.map((proforma): PlanProforma => {
    const { reference, number, customer, finalAmount } = proforma;
    const record = records.get(reference);
    const flags = new Set([
      ...(record ? settlementFlags(record, finalAmount) : []),
      ...invoiceFlags(
        linked.get(reference) ?? [],
        record?.activeConversions ?? [],
      ),
    ]);
    return {
      reference,
      number,
      customer: customer === null ? null : customerOf(customer.detailCode),
      finalAmount,
      mismatched:
        flags.has('obligations-mismatch') ||
        flags.has('invoice-mismatch') ||
        settledOf(reference).fromAccountOtherThan(customer?.detailCode ?? null),
      termsIncomplete: flags.has('incomplete-terms'),
      obligations: obligationsOf(reference),
    };
  });
  const heldReferences = new Set(held.map(({ reference }) => reference));
  const missing = sources.records
    .filter(({ reference }) => !heldReferences.has(reference))
    .map(
      ({ reference }): PlanProforma => ({
        reference,
        number: null,
        customer: null,
        finalAmount: 0n,
        mismatched: false,
        termsIncomplete: false,
        obligations: obligationsOf(reference),
      }),
    );
  return [...held, ...missing];
}

/** Every invoice with terms in force, held or not (area 3b, design §5.7). */
function planInvoices(
  sources: PlanSources,
  customerOf: CustomerOf,
  heldBy: HeldBy,
): PlanInvoice[] {
  const invoices = new Map(
    [...sources.unlinked, ...sources.elsewhere].map((invoice) => [
      invoice.reference,
      invoice,
    ]),
  );
  const settledOf = settledOn('invoice', sources.accounts);
  return sources.agreements.map(({ reference, terms, obligations }) => {
    const invoice = invoices.get(reference) ?? null;
    const detailCode = invoice?.customer?.detailCode;
    const settled = settledOf(reference);
    const active = obligations.filter((obligation) => obligation.isActive());
    // Bounced cheques are the receipts' own decisions, and a return holds the
    // obligations themselves, so neither is looked up here.
    const flags = invoiceTermsFlags(invoice, terms, active, settled, [], []);
    return {
      reference,
      number: invoice?.number ?? null,
      customer: detailCode === undefined ? null : customerOf(detailCode),
      mismatched:
        flags.includes('invoice-mismatch') ||
        flags.includes('customer-mismatch'),
      obligations: active.map((obligation) => ({
        title: obligation.termTitle,
        kind: obligation.kind,
        dueDate: obligation.dueDate,
        stillOwed: stillOwed(
          obligation.amount,
          settled.settledOn(obligation.id.asString()),
        ),
        heldByReturn: heldBy(obligation.id.asString()),
      })),
    };
  });
}

/** What every account settled of each document of this kind, by its reference. */
function settledOn(
  document: ObligationSource['document'],
  accounts: readonly CustomerAccount[],
): (reference: string) => SettledObligations {
  const settled = groupedBy(
    accounts
      .flatMap((account) => activeSettlementsOf(account))
      .filter(({ source }) => source.document === document),
    ({ source }) => source.reference,
  );
  return (reference) => SettledObligations.of(settled.get(reference) ?? []);
}

/** Every receipt held, on its customer's account; then each one an account uses that is not held as that customer's. */
function planReceipts(
  sources: PlanSources,
  customerOf: CustomerOf,
): PlanReceipt[] {
  const accounts = new Map(
    sources.accounts.map((account) => [account.detailCode(), account]),
  );
  const heldBy = groupedBy(
    sources.receipts,
    (receipt) => receipt.customer.detailCode,
  );
  const held = [...heldBy].flatMap(([detailCode, receipts]) => {
    const account =
      accounts.get(detailCode) ?? CustomerAccount.opened(detailCode);
    return receipts.map(
      (receipt): PlanReceipt => ({
        ...usedOf(account, receipt.reference, receipt),
        receipt,
        customer: customerOf(detailCode),
        setAside: account.isSetAside(receipt.reference),
        bouncedFlag: bouncedChequeFlagOf(account, receipt),
      }),
    );
  });
  const elsewhere = sources.accounts.flatMap((account) => {
    const detailCode = account.detailCode();
    const own = new Set(
      (heldBy.get(detailCode) ?? []).map(({ reference }) => reference),
    );
    const used = new Set(
      account
        .activeSettlements()
        .flatMap(({ receiptReference }) =>
          receiptReference === null || own.has(receiptReference)
            ? []
            : [receiptReference],
        ),
    );
    return [...used].map(
      (reference): PlanReceipt => ({
        ...usedOf(account, reference, null),
        receipt: null,
        customer: customerOf(detailCode),
        setAside: false,
        bouncedFlag: null,
      }),
    );
  });
  return [...held, ...elsewhere];
}

function usedOf(
  account: CustomerAccount,
  reference: string,
  receipt: Receipt | null,
): Pick<PlanReceipt, 'reference' | 'used' | 'unallocated'> {
  const { allocated, toCredit, unallocated } = account.receiptAmounts(
    reference,
    receipt?.amount ?? null,
    bounceOf(receipt) !== null,
  );
  return { reference, used: allocated + toCredit, unallocated };
}

function entriesWithin(
  { from, to }: PlanPeriod,
  entries: readonly PlanEntry[],
): PlanEntry[] {
  return entries.filter(
    ({ date }) => !date.isBefore(from) && !date.isAfter(to),
  );
}

/** Each customer once, by name, then code; one the sales data names nowhere last. */
function choicesOf(
  detailCodes: readonly string[],
  customerOf: CustomerOf,
): PlanCustomer[] {
  return [...new Set(detailCodes)]
    .map((detailCode) => customerOf(detailCode))
    .toSorted(
      (left, right) =>
        Number(left.name === null) - Number(right.name === null) ||
        (left.name ?? '').localeCompare(right.name ?? '', 'fa') ||
        left.detailCode.localeCompare(right.detailCode, 'en'),
    );
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

function groupedBy<Item>(
  items: readonly Item[],
  keyOf: (item: Item) => string,
): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const group = groups.get(keyOf(item));
    if (group === undefined) groups.set(keyOf(item), [item]);
    else group.push(item);
  }
  return groups;
}
