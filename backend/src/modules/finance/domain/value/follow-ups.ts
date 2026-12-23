import { CalendarDate } from './calendar-date.vo';
import {
  byDate,
  byTitle,
  owedOf,
  PlanCustomer,
  PlanDecision,
  PlanEntry,
  salesPlan,
} from './sales-plan';
import {
  SalesStanding,
  StandingInvoice,
  StandingProforma,
  StandingReturn,
} from './sales-standing';
import { UnlinkedInvoice } from './unlinked-invoice';

/** What can need follow-up (area 8, design §5.1), in the order of the groups. */
export const FOLLOW_UP_KINDS = [
  'bounced-cheque',
  'overdue-firm',
  'overdue-forecast',
  'proforma-mismatch',
  'sales-invoice-mismatch',
  'receipt-mismatch',
  'cheque-mismatch',
  'return-mismatch',
  'proforma-missing',
  'undecided-return',
  'invoice-to-convert',
  'incomplete-terms',
  'invoice-without-terms',
  'unallocated-receipt',
  'expired-proforma',
  'expiring-proforma',
  'bounced-cheque-awaiting',
  'no-detail-code',
  'no-validity-date',
  'return-before-start',
] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];

/** One thing someone should do. */
export interface FollowUp {
  readonly kind: FollowUpKind;
  readonly date: CalendarDate | null;
  /** In Rial; 0 when what is wrong owes nothing. */
  readonly amount: bigint;
  readonly customer: PlanCustomer | null;
  readonly title: string;
  /** The document to open, at most one of the two; none leads to the customer's account. */
  readonly proformaReference: string | null;
  readonly invoiceReference: string | null;
}

/**
 * Everything that needs someone now (area 8, design §5.1): the sales plan's
 * decisions as the plan takes them, the issues that owe nothing, and what the
 * plan has no word for. A return is listed by itself, with its own amount —
 * not by what its invoice still owes, as the plan has it — so one of a paid
 * invoice is here too. A document may be in several groups, one item for each
 * thing to do. Sorted by kind, date (none last), amount (largest first), then
 * title.
 */
export function followUps(standing: SalesStanding): FollowUp[] {
  const { entries, decisions, settledIssues } = salesPlan(standing);
  return [
    ...[...decisions, ...settledIssues].flatMap((decision) =>
      decided(decision),
    ),
    ...standing.returns.map((returned) => ofReturn(returned)),
    ...standing.proformas.flatMap((proforma) => ofProforma(proforma)),
    ...standing.invoices.flatMap((invoice) => ofInvoice(invoice)),
    ...standing.invoicesWithoutTerms.map((invoice) => withoutTerms(invoice)),
    ...unallocated(entries),
  ].toSorted(
    (left, right) =>
      FOLLOW_UP_KINDS.indexOf(left.kind) -
        FOLLOW_UP_KINDS.indexOf(right.kind) ||
      byDate(left.date, right.date) ||
      Number(right.amount - left.amount) ||
      byTitle(left, right),
  );
}

/** The plan's decision as it is; one on a return gives way to the return's own item. */
function decided({ kind, dueDate, ...item }: PlanDecision): FollowUp[] {
  return kind === 'undecided-return' || kind === 'return-mismatch'
    ? []
    : [{ ...item, kind, date: dueDate }];
}

const RETURN_KINDS = {
  undecided: 'undecided-return',
  mismatched: 'return-mismatch',
  'before-start': 'return-before-start',
} as const satisfies Record<StandingReturn['status'], FollowUpKind>;

/** It is decided on the customer's account, so it names no document. */
function ofReturn(returned: StandingReturn): FollowUp {
  const { status, number, reference, invoice } = returned;
  const title = `مرجوعی ${number ?? reference}`;
  return {
    kind: RETURN_KINDS[status],
    date: returned.date,
    amount: returned.amount,
    customer: returned.customer,
    title:
      invoice === null
        ? title
        : `${title} · فاکتور ${invoice.number ?? invoice.reference}`,
    proformaReference: null,
    invoiceReference: null,
  };
}

/** What a pro-forma needs beyond the plan; one no longer held is `proforma-missing` and nothing more. */
function ofProforma(proforma: StandingProforma): FollowUp[] {
  const { number, reference, customer, status, flags } = proforma;
  if (number === null) return [];
  const about = {
    customer,
    proformaReference: reference,
    invoiceReference: null,
  };
  const whole = {
    ...about,
    date: null,
    amount: proforma.finalAmount,
    title: `پیش‌فاکتور ${number}`,
  };
  const items: FollowUp[] = proforma.toConvert.map((invoice) => ({
    ...about,
    kind: 'invoice-to-convert',
    date: invoice.date,
    amount: invoice.amountForProforma,
    title: `فاکتور ${invoice.number} · ${number}`,
  }));
  if (flags.includes('expired')) {
    items.push({
      ...whole,
      kind: 'expired-proforma',
      date: proforma.validUntil,
    });
  }
  if (flags.includes('expires-soon')) {
    items.push({
      ...whole,
      kind: 'expiring-proforma',
      date: proforma.validUntil,
    });
  }
  // Validity is only the customer's time to accept: over once it is answered.
  if (flags.includes('no-validity-date') && status === 'awaiting') {
    items.push({ ...whole, kind: 'no-validity-date' });
  }
  const matters =
    status === 'awaiting' ||
    status === 'approved' ||
    owedOf(proforma.obligations) > 0n;
  if (flags.includes('no-detail-code') && matters) {
    items.push({ ...whole, kind: 'no-detail-code' });
  }
  return items;
}

function ofInvoice(invoice: StandingInvoice): FollowUp[] {
  if (!invoice.flags.includes('no-detail-code')) return [];
  return [
    {
      kind: 'no-detail-code',
      date: null,
      amount: owedOf(invoice.obligations),
      customer: invoice.customer,
      title: `فاکتور ${invoice.number ?? invoice.reference}`,
      proformaReference: null,
      invoiceReference: invoice.reference,
    },
  ];
}

function withoutTerms(invoice: UnlinkedInvoice): FollowUp {
  return {
    kind: 'invoice-without-terms',
    date: invoice.date,
    amount: invoice.amount,
    customer: invoice.customer,
    title: `فاکتور ${invoice.number}`,
    proformaReference: null,
    invoiceReference: invoice.reference,
  };
}

/** One item per customer, for what the plan counts as unallocated: a mismatched, bounced or set-aside receipt is asked for elsewhere, or not at all. */
function unallocated(entries: readonly PlanEntry[]): FollowUp[] {
  const byCustomer = new Map<string, PlanEntry[]>();
  for (const entry of entries) {
    if (entry.unallocated === 0n || entry.customer === null) continue;
    const { detailCode } = entry.customer;
    byCustomer.set(detailCode, [...(byCustomer.get(detailCode) ?? []), entry]);
  }
  return [...byCustomer.values()].map((receipts) => ({
    kind: 'unallocated-receipt',
    date: null,
    amount: receipts.reduce((sum, each) => sum + each.unallocated, 0n),
    customer: receipts[0].customer,
    title: `${receipts.length} دریافت`,
    proformaReference: null,
    invoiceReference: null,
  }));
}
