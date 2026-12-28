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
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import {
  ObligationSource,
  stillOwed,
} from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeBounce } from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { invoiceTermsFlags } from '@finance/domain/value/invoice-flags';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { obligationTitle } from '@finance/domain/value/obligation';
import {
  OPENING_OBLIGATION_TITLE,
  openingSource,
} from '@finance/domain/value/opening-obligation';
import {
  allProformaFlags,
  bouncedChequeFlags,
} from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { receiptsToSales } from '@finance/domain/value/receipts-to-sales';
import {
  documentReturnFlags,
  ReturnFlag,
} from '@finance/domain/value/return-flags';
import { ReturnPart } from '@finance/domain/value/return-part';
import {
  HeldByReturn,
  PlanCustomer,
  PlanOpening,
  PlanReceipt,
} from '@finance/domain/value/sales-plan';
import {
  SalesStanding,
  StandingInvoice,
  StandingProforma,
  StandingReturn,
} from '@finance/domain/value/sales-standing';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Clock } from '@framework/domain';

import { accountObligations } from './account-obligations';
import { bouncedChequeFlagOf, customerNameOf } from './account-standing';
import { groupedBy } from './grouped-by';
import { invoiceOfCase, SalesReturns } from './sales-returns';

/** What the standing is read from: the ports and readers its queries inject. */
export interface SalesStandingSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly statuses: ProformaStatusReader;
  readonly obligations: ProformaObligationReader;
  readonly accounts: CustomerAccountReader;
  readonly agreements: InvoiceAgreementReader;
  readonly clock: Clock;
}

/** The standing, and each customer's credit balance, read with it, that is not 0. */
export interface SalesStandingReading extends SalesStanding {
  readonly credits: readonly {
    readonly customer: PlanCustomer;
    /** In Rial. */
    readonly balance: bigint;
  }[];
}

/**
 * Where sales stand now, for every customer (area 8): each source read once
 * — five reads of the sales data, in parallel, then finance's own records.
 * A record whose pro-forma the sales data no longer holds from the start
 * date on is asked for too, and so is what an account used of a receipt no
 * longer held as its customer's. An invoice with terms in force that the
 * unlinked read did not answer is asked for by reference, all of them in one
 * more read (area 3b). Reading never writes. `SalesDataUnavailable`
 * propagates.
 */
export async function readSalesStanding(
  sources: SalesStandingSources,
): Promise<SalesStandingReading> {
  const read = await readSources(sources);
  const customerOf = customersByCode(read);
  const returns = salesReturnsOf(read, sources.startDates.current());
  const today = CalendarDate.inTehranOf(sources.clock.now());
  const invoiceNumberOf = invoiceNumbers(read);
  const joined: JoinedSources = {
    read,
    today,
    customerOf,
    returns,
    heldBy: obligationsHeldByReturns(returns, invoiceNumberOf),
    bounceOf: bouncesOf(read.receipts),
  };
  const termed = new Set(read.agreements.map(({ reference }) => reference));
  return {
    today,
    proformas: standingProformas(joined),
    invoices: standingInvoices(joined),
    openings: standingOpenings(joined),
    receipts: planReceipts(read, customerOf),
    returns: standingReturns(joined, invoiceNumberOf),
    invoicesWithoutTerms: read.unlinked
      .filter(({ reference }) => !termed.has(reference))
      .map((invoice) => ({
        ...invoice,
        customer:
          invoice.customer === null
            ? null
            : {
                ...invoice.customer,
                name:
                  customerOf(invoice.customer.detailCode).name ??
                  invoice.customer.name,
              },
      })),
    credits: read.accounts
      .map((account) => ({
        customer: customerOf(account.detailCode()),
        balance: account.creditBalance(),
      }))
      .filter(({ balance }) => balance !== 0n),
  };
}

/** Every source of the standing, each read once, the sales data's from the start date on. */
interface ReadSources {
  readonly proformas: readonly ProformaSummary[];
  readonly invoices: readonly LinkedInvoice[];
  /** Every one, pending and set aside too: they name customers and tell bounces. What counts is `planReceipts`. */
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

async function readSources({
  salesDocuments,
  startDates,
  statuses,
  obligations,
  accounts: customerAccounts,
  agreements: invoiceAgreements,
}: SalesStandingSources): Promise<ReadSources> {
  const start = startDates.current();
  const [proformas, invoices, receipts, answered, returns] = await Promise.all([
    salesDocuments.proformasSince(start),
    salesDocuments.invoicesLinkedSince(start),
    salesDocuments.receiptsSince(start),
    salesDocuments.invoicesWithoutProformaSince(start),
    salesDocuments.returnsSince(start),
  ]);
  const unlinked = answered.filter(
    (invoice) => start.includes(invoice.date) && invoice.amount > 0n,
  );
  const records = await statuses.currentStatuses();
  const accounts = await customerAccounts.all();
  const agreements = await invoiceAgreements.withTerms();
  const read = new Set(unlinked.map(({ reference }) => reference));
  const missing = agreements
    .map(({ reference }) => reference)
    .filter((reference) => !read.has(reference));
  const elsewhere =
    missing.length === 0
      ? []
      : await salesDocuments.invoicesByReferences(missing, start);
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
    obligations: await obligations.obligationsOf([...references]),
    returns,
  };
}

/** Names a customer by its detail code, alike wherever it shows: as the sales data names it now, `null` when it names it nowhere. */
type CustomerOf = (detailCode: string) => PlanCustomer;

function customersByCode(sources: ReadSources): CustomerOf {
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

/** Every return and the decisions in force, with what the documents concerned owe. */
function salesReturnsOf(
  sources: ReadSources,
  start: FinanceStartDate,
): SalesReturns {
  return new SalesReturns({
    start,
    parts: sources.returns,
    decisions: sources.accounts.flatMap((account) =>
      account.returnDecisions().filter((decision) => decision.inForce),
    ),
    // No return touches an opening obligation.
    obligations: accountObligations(
      sources.obligations,
      sources.agreements,
      [],
    ),
    settlements: sources.accounts.flatMap((account) =>
      account.activeObligationSettlements(),
    ),
  });
}

/** The return an active obligation waits on (area 7), by its id. */
type HeldBy = (obligationId: string) => HeldByReturn | null;

/** What the standing's parts are joined from: the sources, and what several parts look up. */
interface JoinedSources {
  readonly read: ReadSources;
  readonly today: CalendarDate;
  readonly customerOf: CustomerOf;
  readonly returns: SalesReturns;
  readonly heldBy: HeldBy;
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
}

function bouncesOf(receipts: readonly Receipt[]): JoinedSources['bounceOf'] {
  const bounces = new Map(
    receipts.map((receipt) => [receipt.reference, bounceOf(receipt)]),
  );
  return (reference) => bounces.get(reference) ?? null;
}

/** An invoice's number by its reference; `null` when no read answered it. */
function invoiceNumbers(
  sources: ReadSources,
): (reference: string) => string | null {
  const numbers = new Map(
    [...sources.invoices, ...sources.unlinked, ...sources.elsewhere].map(
      ({ reference, number }) => [reference, number],
    ),
  );
  return (reference) => numbers.get(reference) ?? null;
}

/** Each return that needs someone, once, whatever its documents show of it (area 7's flags). */
function standingReturns(
  { read, returns, customerOf }: JoinedSources,
  invoiceNumberOf: (reference: string) => string | null,
): StandingReturn[] {
  return returns.cases.flatMap((returned): StandingReturn[] => {
    const flag = returns.flagsOf(returned).at(0);
    if (flag === undefined) return [];
    const { part, decision } = returned;
    const invoice = invoiceOfCase(returned);
    const detailCode =
      decision?.detailCode ?? part?.customer?.detailCode ?? null;
    return [
      {
        status: RETURN_STATUSES[flag],
        number: part?.number ?? null,
        reference: part?.reference ?? decision!.partReference,
        date: part?.date ?? null,
        amount: part?.amount ?? decision!.amount,
        customer:
          detailCode === null
            ? null
            : {
                detailCode,
                name:
                  customerOf(detailCode).name ??
                  customerNameOf(detailCode, [], read.returns),
              },
        invoice:
          invoice === null
            ? null
            : {
                reference: invoice,
                number: part?.invoice?.number ?? invoiceNumberOf(invoice),
              },
      },
    ];
  });
}

const RETURN_STATUSES: Record<ReturnFlag, StandingReturn['status']> = {
  'undecided-return': 'undecided',
  'return-mismatch': 'mismatched',
  'return-before-start': 'before-start',
};

/** The obligations of each invoice with an undecided return, or one decided unlike the sales data now; undecided wins on an invoice with both. */
function obligationsHeldByReturns(
  returns: SalesReturns,
  invoiceNumberOf: (reference: string) => string | null,
): HeldBy {
  const held = new Map<string, HeldByReturn>();
  for (const returned of returns.cases) {
    const invoiceReference = invoiceOfCase(returned);
    const kind = documentReturnFlags(returns.flagsOf(returned)).at(0);
    if (kind === undefined || invoiceReference === null) continue;
    const invoiceNumber =
      returned.part?.invoice?.number ?? invoiceNumberOf(invoiceReference);
    for (const { id } of returns.owingOf(returned)) {
      if (kind === 'return-mismatch' && held.has(id)) continue;
      held.set(id, { kind, invoiceReference, invoiceNumber });
    }
  }
  return (obligationId) => held.get(obligationId) ?? null;
}

/** Every pro-forma held, then each record whose pro-forma is not. */
function standingProformas({
  read: sources,
  today,
  customerOf,
  returns,
  heldBy,
  bounceOf,
}: JoinedSources): StandingProforma[] {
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

  const held = sources.proformas.map((proforma): StandingProforma => {
    const { reference, number, customer, finalAmount } = proforma;
    const record = records.get(reference);
    const invoices = linked.get(reference) ?? [];
    const converted = new Set(
      record?.activeConversions.map((each) => each.invoiceReference),
    );
    const flags = allProformaFlags(
      {
        proforma,
        record: record ?? null,
        linked: invoices,
        settlements: settledOf(reference).list(),
        bounceOf,
        returns: returns.documentFlagsOf(returns.ofProforma(reference)),
      },
      today,
    );
    return {
      reference,
      number,
      customer: customer === null ? null : customerOf(customer.detailCode),
      finalAmount,
      mismatched:
        flags.includes('obligations-mismatch') ||
        flags.includes('invoice-mismatch') ||
        flags.includes('customer-mismatch'),
      termsIncomplete: flags.includes('incomplete-terms'),
      status: record?.status ?? 'awaiting',
      validUntil: proforma.validUntil,
      flags,
      toConvert: invoices.filter(
        (invoice) =>
          !converted.has(invoice.reference) && invoice.amountForProforma > 0n,
      ),
      obligations: obligationsOf(reference),
    };
  });
  const heldReferences = new Set(held.map(({ reference }) => reference));
  const missing = sources.records
    .filter(({ reference }) => !heldReferences.has(reference))
    .map(
      ({ reference, status }): StandingProforma => ({
        reference,
        number: null,
        customer: null,
        finalAmount: 0n,
        mismatched: false,
        termsIncomplete: false,
        status,
        validUntil: null,
        flags: [],
        toConvert: [],
        obligations: obligationsOf(reference),
      }),
    );
  return [...held, ...missing];
}

/** Every invoice with terms in force, held or not (area 3b, design §5.7). */
function standingInvoices({
  read: sources,
  customerOf,
  returns,
  heldBy,
  bounceOf,
}: JoinedSources): StandingInvoice[] {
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
    const flags = invoiceTermsFlags(
      invoice,
      terms,
      active,
      settled,
      bouncedChequeFlags(settled.list(), bounceOf),
      returns.documentFlagsOf(returns.ofInvoice(reference)),
    );
    return {
      reference,
      number: invoice?.number ?? null,
      customer: detailCode === undefined ? null : customerOf(detailCode),
      mismatched:
        flags.includes('invoice-mismatch') ||
        flags.includes('customer-mismatch'),
      flags,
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

/** Each account's active opening obligations: the debts from before finance's start, which only it settles. */
function standingOpenings({
  read: sources,
  customerOf,
}: JoinedSources): PlanOpening[] {
  return sources.accounts.flatMap((account): PlanOpening[] => {
    const openings = account.activeOpeningObligations();
    if (openings.length === 0) return [];
    const source = openingSource(account.detailCode());
    return [
      {
        customer: customerOf(account.detailCode()),
        obligations: openings.map(({ id, amount, dueDate }) => ({
          title: OPENING_OBLIGATION_TITLE,
          kind: 'firm',
          dueDate,
          stillOwed: stillOwed(
            amount,
            account.settledOn({ source, obligationId: id }),
          ),
          heldByReturn: null,
        })),
      },
    ];
  });
}

/** What every account settled of each document of this kind, by its reference. */
function settledOn(
  document: ObligationSource['document'],
  accounts: readonly CustomerAccount[],
): (reference: string) => SettledObligations {
  const settled = groupedBy(
    accounts
      .flatMap((account) => account.activeObligationSettlements())
      .filter(({ source }) => source.document === document),
    ({ source }) => source.reference,
  );
  return (reference) => SettledObligations.of(settled.get(reference) ?? []);
}

/** Every receipt held and allocated to sales, on its customer's account; then each one the account uses that is not held as that customer's. */
function planReceipts(
  sources: ReadSources,
  customerOf: CustomerOf,
): PlanReceipt[] {
  const heldBy = groupedBy(
    sources.receipts,
    (receipt) => receipt.customer.detailCode,
  );
  return sources.accounts.flatMap((account) => {
    const detailCode = account.detailCode();
    const customer = customerOf(detailCode);
    const toSales = receiptsToSales(heldBy.get(detailCode) ?? [], account);
    const held = toSales.map(
      (receipt): PlanReceipt => ({
        ...usedOf(account, receipt.reference, receipt),
        receipt,
        customer,
        bouncedFlag: bouncedChequeFlagOf(account, receipt),
      }),
    );
    const own = new Set(toSales.map(({ reference }) => reference));
    const used = new Set(
      account
        .activeSettlements()
        .flatMap(({ receiptReference }) =>
          receiptReference === null || own.has(receiptReference)
            ? []
            : [receiptReference],
        ),
    );
    const elsewhere = [...used].map(
      (reference): PlanReceipt => ({
        ...usedOf(account, reference, null),
        receipt: null,
        customer,
        bouncedFlag: null,
      }),
    );
    return [...held, ...elsewhere];
  });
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
