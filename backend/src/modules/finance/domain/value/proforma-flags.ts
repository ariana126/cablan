import { CalendarDate } from './calendar-date.vo';
import { ProformaStatusName } from './proforma-status-name';
import { ProformaSummary } from './proforma-summary';
import { resolveSettlement, SettlementStanding } from './settlement-terms';

/**
 * What needs follow-up on a pro-forma (area 1's design §5.2, then area 2's
 * §5.4), in this order.
 */
export const PROFORMA_FLAGS = [
  'expires-soon',
  'expired',
  'no-validity-date',
  'no-detail-code',
  'incomplete-terms',
  'obligations-mismatch',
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
}

/**
 * The settlement flags (area 2, design §5.4) — the one rule, for the
 * record and for the list's rows alike — computed when read, both only while
 * approved and never both: the terms resolved against the final amount now,
 * then `incomplete-terms` with no terms or terms that are not complete;
 * `obligations-mismatch` with complete terms whose active obligations (0
 * when none) add up to something else than the final amount now — Nosa's
 * amount edited in place.
 */
export function settlementFlags(
  standing: SettlementFlagStanding,
  finalAmount: bigint,
): ProformaFlag[] {
  if (standing.status !== 'approved') return [];
  const settlement = resolveSettlement(standing, finalAmount);
  if (settlement === null || !settlement.complete) return ['incomplete-terms'];
  return standing.activeObligationsTotal === settlement.finalAmount
    ? []
    : ['obligations-mismatch'];
}
