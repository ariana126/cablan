import { CalendarDate } from './calendar-date.vo';
import { ProformaStatusName } from './proforma-status-name';
import { ProformaSummary } from './proforma-summary';

/** What needs follow-up on a pro-forma (design §5.2), in this order. */
export const PROFORMA_FLAGS = [
  'expires-soon',
  'expired',
  'no-validity-date',
  'no-detail-code',
] as const;

export type ProformaFlag = (typeof PROFORMA_FLAGS)[number];

const EXPIRES_SOON_DAYS = 3;

/**
 * The flags of `proforma` in `status` on `today` (Tehran) — computed when
 * read, never stored. The expiry flags only while it is open (awaiting or
 * approved); the validity date's own day is still valid.
 */
export function proformaFlags(
  proforma: ProformaSummary,
  status: ProformaStatusName,
  today: CalendarDate,
): ProformaFlag[] {
  const flags: ProformaFlag[] = [];
  const open = status === 'awaiting' || status === 'approved';
  const validUntil = proforma.validUntil;
  if (open && validUntil !== null) {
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
