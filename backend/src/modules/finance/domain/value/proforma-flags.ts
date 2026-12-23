import {
  BOUNCED_CHEQUE_FLAGS,
  BouncedChequeFlag,
  bouncedChequeFlag,
} from './account-flags';
import { CalendarDate } from './calendar-date.vo';
import { ChequeBounce } from './cheque-standing';
import { ProformaStatusName } from './proforma-status-name';
import { ProformaSummary } from './proforma-summary';
import { DOCUMENT_RETURN_FLAGS, DocumentReturnFlag } from './return-flags';
import { ActiveSettlement, SettledObligations } from './settled-obligations';
import { resolveSettlement, SettlementStanding } from './settlement-terms';

/**
 * What needs follow-up on a pro-forma (area 1's design §5.2, then area 2's
 * §5.4, then area 3's §5.5, then area 4's §5.6, then area 5's §5.3, then
 * area 7's §5.5), in this order.
 */
export const PROFORMA_FLAGS = [
  'expires-soon',
  'expired',
  'no-validity-date',
  'no-detail-code',
  'incomplete-terms',
  'obligations-mismatch',
  'invoice-to-convert',
  'invoice-mismatch',
  'customer-mismatch',
  ...BOUNCED_CHEQUE_FLAGS,
  ...DOCUMENT_RETURN_FLAGS,
] as const;

export type ProformaFlag = (typeof PROFORMA_FLAGS)[number];

const EXPIRES_SOON_DAYS = 3;

/**
 * The flags of `proforma` in `status` on `today` (Tehran) — computed when
 * read, never stored. The expiry flags only while it is awaiting approval
 * (an approved pro-forma doesn't expire: validity is only the customer's time
 * to accept); the validity date's own day is still valid.
 */
export function proformaFlags(
  proforma: ProformaSummary,
  status: ProformaStatusName,
  today: CalendarDate,
): ProformaFlag[] {
  const flags: ProformaFlag[] = [];
  const validUntil = proforma.validUntil;
  if (status === 'awaiting' && validUntil !== null) {
    if (today.isAfter(validUntil)) {
      flags.push('expired');
    } else if (!today.isBefore(validUntil.plusDays(-EXPIRES_SOON_DAYS))) {
      flags.push('expires-soon');
    }
  }
  if (validUntil === null) flags.push('no-validity-date');
  if (proforma.customer === null) flags.push('no-detail-code');
  return flags;
}

/** What area 2's flags read of a pro-forma's record. */
export interface SettlementFlagStanding extends SettlementStanding {
  readonly status: ProformaStatusName;
  /** The active obligations' total, 0 when none. */
  readonly activeObligationsTotal: bigint;
  /** The active conversions' surplus (area 3), 0 when none. */
  readonly activeConversionSurplus: bigint;
  /** What return decisions in force put back into forecast (area 7), 0 when none. */
  readonly returnedTotal: bigint;
}

/**
 * The settlement flags (area 2, design §5.4) — the one rule, for the
 * record and for the list's rows alike — computed when read, both only while
 * approved and never both: the terms resolved against the final amount now,
 * then `incomplete-terms` with no terms or terms that are not complete;
 * `obligations-mismatch` with complete terms whose active obligations (0
 * when none), less the active conversions' surplus (area 3: firm with no
 * forecast to shrink) and what returns put back into forecast (area 7), add up to something else than the final amount now —
 * Nosa's amount edited in place.
 */
export function settlementFlags(
  standing: SettlementFlagStanding,
  finalAmount: bigint,
): ProformaFlag[] {
  if (standing.status !== 'approved') return [];
  const settlement = resolveSettlement(standing, finalAmount);
  if (settlement === null || !settlement.complete) return ['incomplete-terms'];
  const counted =
    standing.activeObligationsTotal -
    standing.activeConversionSurplus -
    standing.returnedTotal;
  return counted === settlement.finalAmount ? [] : ['obligations-mismatch'];
}

/** What the invoice flags read of an active conversion. */
export interface ConvertedInvoiceStanding {
  readonly invoiceReference: string;
  /** I, in Rial, as converted. */
  readonly invoiceAmount: bigint;
}

/** What the invoice flags read of an invoice the sales data links now. */
export interface LinkedInvoiceStanding {
  readonly reference: string;
  /** In Rial: its lines of this pro-forma. */
  readonly amountForProforma: bigint;
}

/**
 * The invoice flags (area 3, design §5.5), at any status, computed when
 * read: `invoice-to-convert` when the sales data links an invoice to the
 * pro-forma with no active conversion; `invoice-mismatch` when an active
 * conversion's invoice is no longer linked to it — or no longer held — or
 * now gives another amount for it than the one converted.
 */
export function invoiceFlags(
  linked: readonly LinkedInvoiceStanding[],
  activeConversions: readonly ConvertedInvoiceStanding[],
): ProformaFlag[] {
  const flags: ProformaFlag[] = [];
  const converted = (reference: string) =>
    activeConversions.some(
      (conversion) => conversion.invoiceReference === reference,
    );
  if (linked.some((invoice) => !converted(invoice.reference))) {
    flags.push('invoice-to-convert');
  }
  const mismatched = activeConversions.some((conversion) => {
    const now = linked.find(
      (invoice) => invoice.reference === conversion.invoiceReference,
    );
    return (
      now === undefined || now.amountForProforma !== conversion.invoiceAmount
    );
  });
  if (mismatched) flags.push('invoice-mismatch');
  return flags;
}

/**
 * The flags of the bounced cheques a pro-forma's obligations are settled by
 * (area 5, design §5.3), at any status: each active allocation's, once each.
 * A credit spend names no receipt — credit is pooled — and flags nothing.
 * `bounceOf` is the bounce in force of a receipt the sales data holds now.
 */
export function bouncedChequeFlags(
  settlements: readonly Pick<
    ActiveSettlement,
    'amount' | 'receiptReference' | 'awaitedBounces'
  >[],
  bounceOf: (receiptReference: string) => ChequeBounce | null,
): BouncedChequeFlag[] {
  const raised = new Set(
    settlements.map(({ amount, receiptReference, awaitedBounces }) =>
      receiptReference === null
        ? null
        : bouncedChequeFlag(bounceOf(receiptReference), amount, awaitedBounces),
    ),
  );
  return BOUNCED_CHEQUE_FLAGS.filter((flag) => raised.has(flag));
}

/** What every flag of one pro-forma is computed from. */
export interface ProformaFlagSources {
  readonly proforma: ProformaSummary;
  /** Its record; `null` for one nobody touched, which is awaiting. */
  readonly record:
    | (SettlementFlagStanding & {
        readonly activeConversions: readonly ConvertedInvoiceStanding[];
      })
    | null;
  /** The invoices the sales data links to it now. */
  readonly linked: readonly LinkedInvoiceStanding[];
  /** Every account's active settlements of its obligations. */
  readonly settlements: readonly ActiveSettlement[];
  /** The bounce in force of a receipt the sales data holds now. */
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
  /** What its sales returns raise (area 7). */
  readonly returns: readonly DocumentReturnFlag[];
}

/** Every flag of a pro-forma on `today`, in the contract's order: the one reading the list and the follow-ups share (area 8). */
export function allProformaFlags(
  {
    proforma,
    record,
    linked,
    settlements,
    bounceOf,
    returns,
  }: ProformaFlagSources,
  today: CalendarDate,
): ProformaFlag[] {
  const customerMismatch = SettledObligations.of(
    settlements,
  ).fromAccountOtherThan(proforma.customer?.detailCode ?? null);
  return [
    ...proformaFlags(proforma, record?.status ?? 'awaiting', today),
    ...(record === null ? [] : settlementFlags(record, proforma.finalAmount)),
    ...invoiceFlags(linked, record?.activeConversions ?? []),
    ...(customerMismatch ? (['customer-mismatch'] as const) : []),
    ...bouncedChequeFlags(settlements, bounceOf),
    ...returns,
  ];
}
