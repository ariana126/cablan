import { BOUNCED_CHEQUE_FLAGS, BouncedChequeFlag } from './account-flags';
import { CalendarDate } from './calendar-date.vo';
import { ChequeState } from './cheque-standing';
import { ObligationKind } from './obligation';
import { bounceOf, Receipt, receiptLabel } from './receipt';
import { DOCUMENT_RETURN_FLAGS, DocumentReturnFlag } from './return-flags';

/** The plan's columns (area 6, design §4.1), in this order. */
export const PLAN_COLUMNS = [
  'received',
  'cheques',
  'firm',
  'forecast',
] as const;
export type PlanColumn = (typeof PLAN_COLUMNS)[number];

/** What is left out of the plan for someone to decide on (design §4.4), in the contract's order. */
export const DECISION_KINDS = [
  'overdue-firm',
  'overdue-forecast',
  ...BOUNCED_CHEQUE_FLAGS,
  'cheque-mismatch',
  'receipt-mismatch',
  'proforma-mismatch',
  'proforma-missing',
  'incomplete-terms',
  'sales-invoice-mismatch',
  ...DOCUMENT_RETURN_FLAGS,
] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

/** Those that need someone even when nothing is owed (area 8, design §5.1). */
const ISSUE_KINDS: ReadonlySet<DecisionKind> = new Set([
  'proforma-mismatch',
  'proforma-missing',
  'incomplete-terms',
  'sales-invoice-mismatch',
]);

export interface PlanCustomer {
  readonly detailCode: string;
  /** `null` when the sales data names the customer nowhere now. */
  readonly name: string | null;
}

/** An active obligation. */
export interface PlanObligation {
  readonly title: string;
  readonly kind: ObligationKind;
  readonly dueDate: CalendarDate;
  /** In Rial, every account's settlements counted. */
  readonly stillOwed: bigint;
  /** (Area 7) the return its invoice waits on: undecided, or decided unlike the sales data now; `null` for none. */
  readonly heldByReturn: HeldByReturn | null;
}

/** Why a returned invoice's obligations count nowhere until someone decides. */
export interface HeldByReturn {
  /** An undecided return before a mismatched one, on an invoice with both. */
  readonly kind: DocumentReturnFlag;
  readonly invoiceReference: string;
  /** `null` when the sales data no longer gives it. */
  readonly invoiceNumber: string | null;
}

/** What the plan reads of a pro-forma: the sales data's facts now, and its record's. */
export interface PlanProforma {
  readonly reference: string;
  /** `null`: the sales data no longer holds it from the start date on. */
  readonly number: string | null;
  /** Its customer now; `null` when it matches no detail account. */
  readonly customer: PlanCustomer | null;
  readonly finalAmount: bigint;
  /** Its obligations, an invoice of it or its customer no longer match the sales data. */
  readonly mismatched: boolean;
  readonly termsIncomplete: boolean;
  /** The active ones alone. */
  readonly obligations: readonly PlanObligation[];
}

/** What the plan reads of an invoice with terms of its own (area 3b): the sales data's facts now, and its agreement's. */
export interface PlanInvoice {
  readonly reference: string;
  /** `null`: the sales data no longer holds it from the start date on. */
  readonly number: string | null;
  /** Its customer now; `null` when it matches no detail account, or is not held. */
  readonly customer: PlanCustomer | null;
  /** Its terms or its customer no longer match the sales data. */
  readonly mismatched: boolean;
  /** The active ones alone. */
  readonly obligations: readonly PlanObligation[];
}

/** (Opening obligations) what a customer still owes from before finance's start, behind no document. */
export interface PlanOpening {
  readonly customer: PlanCustomer;
  /** The active ones alone, all firm. */
  readonly obligations: readonly PlanObligation[];
}

/** What the plan reads of a receipt to sales, on the account of `customer`. */
export interface PlanReceipt {
  readonly reference: string;
  /** `null`: the sales data does not hold it as this customer's from the start date on. */
  readonly receipt: Receipt | null;
  readonly customer: PlanCustomer;
  /** In Rial: allocated and moved to credit. */
  readonly used: bigint;
  readonly unallocated: bigint;
  /** Set when it is a bounced cheque something is used of. */
  readonly bouncedFlag: BouncedChequeFlag | null;
}

/** An amount in the plan: one record, in one column, on one day. */
export interface PlanEntry {
  readonly column: PlanColumn;
  readonly date: CalendarDate;
  readonly amount: bigint;
  /** The part of a receipt neither allocated nor moved to credit; 0 for an obligation. */
  readonly unallocated: bigint;
  readonly customer: PlanCustomer | null;
  readonly title: string;
  readonly chequeState: ChequeState | null;
  readonly proformaReference: string | null;
  /** The invoice whose own terms an obligation came from; one converted on a pro-forma names the pro-forma alone. */
  readonly invoiceReference: string | null;
}

/** An amount left out of the plan until someone decides on it. */
export interface PlanDecision {
  readonly kind: DecisionKind;
  readonly dueDate: CalendarDate | null;
  readonly amount: bigint;
  readonly customer: PlanCustomer | null;
  readonly title: string;
  readonly proformaReference: string | null;
  /** The invoice whose own terms an obligation came from; one converted on a pro-forma names the pro-forma alone. */
  readonly invoiceReference: string | null;
}

/** The columns' totals, in Rial, `unallocated` being part of the first two. */
export interface PlanAmounts {
  readonly received: bigint;
  readonly cheques: bigint;
  readonly firm: bigint;
  readonly forecast: bigint;
  readonly unallocated: bigint;
}

export interface SalesPlanItems {
  readonly entries: PlanEntry[];
  readonly decisions: PlanDecision[];
  /** (Area 8) what is wrong though nothing is owed, so no amount is left out of the plan: `amount` 0, never a decision too. */
  readonly settledIssues: readonly PlanDecision[];
}

/**
 * What counts in the sales plan and what is left out of it to be decided on
 * (area 6, design §4.1, §4.4) — each amount in one place at most: a receipt
 * is a column's or a decision's, whole; a pro-forma or an invoice out of step
 * with the sales data is one decision for all it still owes; an invoice whose
 * return is undecided or mismatched (area 7) is one for what it still owes; an opening obligation, having
 * no document to disagree with, is placed by its due date alone. What owes nothing, or
 * leaves nothing to decide, is in neither; when such a document is out of
 * step, incomplete or gone all the same, it is a settled issue (area 8).
 * Sorted: the entries by date, column, then title; the decisions and issues
 * by kind, due date, then title.
 */
export function salesPlan(sources: {
  today: CalendarDate;
  proformas: readonly PlanProforma[];
  invoices: readonly PlanInvoice[];
  openings: readonly PlanOpening[];
  receipts: readonly PlanReceipt[];
}): SalesPlanItems {
  const placed = [
    ...sources.receipts.map((receipt) => placeReceipt(receipt)),
    ...sources.proformas.flatMap((proforma) =>
      placeProforma(proforma, sources.today),
    ),
    ...sources.invoices.flatMap((invoice) =>
      placeInvoice(invoice, sources.today),
    ),
    ...sources.openings.flatMap((opening) =>
      placeOpening(opening, sources.today),
    ),
  ];
  const undecided = placed
    .flatMap((item) => (item !== null && 'kind' in item ? [item] : []))
    .toSorted(
      (left, right) =>
        DECISION_KINDS.indexOf(left.kind) -
          DECISION_KINDS.indexOf(right.kind) ||
        byDate(left.dueDate, right.dueDate) ||
        byTitle(left, right),
    );
  return {
    entries: placed
      .flatMap((item) => (item !== null && 'column' in item ? [item] : []))
      .filter((entry) => entry.amount > 0n)
      .toSorted(
        (left, right) =>
          byDate(left.date, right.date) ||
          PLAN_COLUMNS.indexOf(left.column) -
            PLAN_COLUMNS.indexOf(right.column) ||
          byTitle(left, right),
      ),
    decisions: undecided.filter((decision) => decision.amount > 0n),
    settledIssues: undecided.filter(
      ({ kind, amount }) => amount === 0n && ISSUE_KINDS.has(kind),
    ),
  };
}

/** Each column added up apart; `unallocated` over the receipts and cheques. */
export function planAmounts(entries: readonly PlanEntry[]): PlanAmounts {
  const total = (column: PlanColumn) =>
    entries
      .filter((entry) => entry.column === column)
      .reduce((sum, entry) => sum + entry.amount, 0n);
  return {
    received: total('received'),
    cheques: total('cheques'),
    firm: total('firm'),
    forecast: total('forecast'),
    unallocated: entries.reduce((sum, entry) => sum + entry.unallocated, 0n),
  };
}

/** Design §4.4's order for a receipt: no longer what was used, unlike its cheques, bounced, then a column. */
function placeReceipt(item: PlanReceipt): PlanEntry | PlanDecision | null {
  const { receipt, used, customer } = item;
  const about = {
    customer,
    title: receiptTitle(receipt, item.reference),
    proformaReference: null,
    invoiceReference: null,
  };
  if (receipt === null) {
    return { ...about, kind: 'receipt-mismatch', dueDate: null, amount: used };
  }
  const amount = receipt.amount;
  if (used > amount) {
    return { ...about, kind: 'receipt-mismatch', dueDate: null, amount };
  }
  if (receipt.chequeMismatch) {
    return { ...about, kind: 'cheque-mismatch', dueDate: null, amount };
  }
  const { cheque } = receipt;
  if (cheque !== null && bounceOf(receipt) !== null) {
    // Nothing used of it: nothing to decide (area 5, design §5.3).
    return item.bouncedFlag === null
      ? null
      : { ...about, kind: item.bouncedFlag, dueDate: cheque.dueDate, amount };
  }
  return {
    ...about,
    column: cheque === null ? 'received' : 'cheques',
    date: cheque === null ? receipt.date : cheque.dueDate,
    amount,
    unallocated: item.unallocated,
    chequeState: cheque?.standing.state ?? null,
  };
}

/** A cheque by its number; any other receipt by what the sales data says of it, else by its voucher (`receiptLabel`). */
function receiptTitle(receipt: Receipt | null, reference: string): string {
  const description =
    receipt?.cheque === null ? receipt.description?.trim() : undefined;
  return description || receiptLabel(receipt, reference);
}

/** Design §4.4's order for a pro-forma: not held, mismatched, incomplete terms — each for all of it — then each obligation. */
function placeProforma(
  proforma: PlanProforma,
  today: CalendarDate,
): (PlanEntry | PlanDecision)[] {
  const { reference, number, customer, obligations } = proforma;
  const owed = owedOf(obligations);
  if (number === null) {
    // No active obligation: nothing of it was ever counted on, or all is out.
    if (obligations.length === 0) return [];
    return [
      {
        kind: 'proforma-missing',
        dueDate: null,
        amount: owed,
        customer: null,
        title: `پیش‌فاکتور ${reference}`,
        proformaReference: null,
        invoiceReference: null,
      },
    ];
  }
  const about = {
    customer,
    proformaReference: reference,
    invoiceReference: null,
  };
  const whole = { ...about, dueDate: null, title: `پیش‌فاکتور ${number}` };
  if (proforma.mismatched) {
    return [{ ...whole, kind: 'proforma-mismatch', amount: owed }];
  }
  if (proforma.termsIncomplete) {
    const amount = obligations.length === 0 ? proforma.finalAmount : owed;
    return [{ ...whole, kind: 'incomplete-terms', amount }];
  }
  return placeObligations(obligations, about, number, today);
}

/** An invoice out of step with the sales data is one decision for all it still owes, else each obligation (area 3b, design §5.7). */
function placeInvoice(
  invoice: PlanInvoice,
  today: CalendarDate,
): (PlanEntry | PlanDecision)[] {
  const { reference, customer, obligations } = invoice;
  const title = `فاکتور ${invoice.number ?? reference}`;
  const about = {
    customer,
    proformaReference: null,
    invoiceReference: reference,
  };
  if (invoice.mismatched) {
    const amount = owedOf(obligations);
    return [
      {
        ...about,
        kind: 'sales-invoice-mismatch',
        dueDate: null,
        amount,
        title,
      },
    ];
  }
  return placeObligations(obligations, about, title, today);
}

/** An opening obligation has no document to be out of step with: each is placed by its date, under its own title. */
function placeOpening(
  { customer, obligations }: PlanOpening,
  today: CalendarDate,
): (PlanEntry | PlanDecision)[] {
  const about = {
    customer,
    proformaReference: null,
    invoiceReference: null,
  };
  return obligations.map((obligation) =>
    placeByDueDate(obligation, { ...about, title: obligation.title }, today),
  );
}

/**
 * Those a return holds, one decision per invoice (area 7, design §5.6),
 * overdue or not; each other in its column on its due date, or overdue,
 * titled «<obligation> · <document>».
 */
function placeObligations(
  obligations: readonly PlanObligation[],
  about: Pick<PlanEntry, 'customer' | 'proformaReference' | 'invoiceReference'>,
  document: string,
  today: CalendarDate,
): (PlanEntry | PlanDecision)[] {
  const free = obligations.filter((each) => each.heldByReturn === null);
  const placed = free.map((obligation) =>
    placeByDueDate(
      obligation,
      { ...about, title: `${obligation.title} · ${document}` },
      today,
    ),
  );
  return [...heldByReturns(obligations, about, document), ...placed];
}

/** What an obligation still owes: in its column on its due date, or overdue. */
function placeByDueDate(
  { kind, dueDate, stillOwed }: PlanObligation,
  about: Pick<
    PlanEntry,
    'customer' | 'proformaReference' | 'invoiceReference' | 'title'
  >,
  today: CalendarDate,
): PlanEntry | PlanDecision {
  const owed = { ...about, amount: stillOwed };
  return dueDate.isBefore(today)
    ? { ...owed, kind: `overdue-${kind}` as const, dueDate }
    : {
        ...owed,
        column: kind,
        date: dueDate,
        unallocated: 0n,
        chequeState: null,
      };
}

/** One decision per invoice a return holds, for all its obligations still owe; it links to the customer's account, so it names no document. */
function heldByReturns(
  obligations: readonly PlanObligation[],
  {
    customer,
    proformaReference,
  }: Pick<PlanEntry, 'customer' | 'proformaReference'>,
  document: string,
): PlanDecision[] {
  const byInvoice = new Map<
    string,
    { held: HeldByReturn; obligations: PlanObligation[] }
  >();
  for (const obligation of obligations) {
    const held = obligation.heldByReturn;
    if (held === null) continue;
    const group = byInvoice.get(held.invoiceReference);
    if (group === undefined) {
      byInvoice.set(held.invoiceReference, { held, obligations: [obligation] });
    } else {
      group.obligations.push(obligation);
    }
  }
  return [...byInvoice.values()].map(({ held, obligations: owing }) => {
    const invoice = `فاکتور ${held.invoiceNumber ?? held.invoiceReference}`;
    return {
      kind: held.kind,
      dueDate: null,
      amount: owedOf(owing),
      customer,
      title: proformaReference === null ? invoice : `${invoice} · ${document}`,
      proformaReference: null,
      invoiceReference: null,
    };
  });
}

/** What the obligations still owe together, in Rial. */
export function owedOf(obligations: readonly PlanObligation[]): bigint {
  return obligations.reduce((sum, each) => sum + each.stillOwed, 0n);
}

/** Earliest first, no date last. */
export function byDate(
  left: CalendarDate | null,
  right: CalendarDate | null,
): number {
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null);
  }
  if (left.isBefore(right)) return -1;
  return left.isAfter(right) ? 1 : 0;
}

export function byTitle(
  left: { title: string },
  right: { title: string },
): number {
  return left.title.localeCompare(right.title, 'fa', { numeric: true });
}
