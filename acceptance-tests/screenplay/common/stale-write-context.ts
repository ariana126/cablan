/**
 * Which record the last finance «تلاش …» wrote with a version it had read: a pro-forma (areas 2 and
 * 3 — a stale `expectedVersion` is 409 `proforma-changed`), a customer's account (area 4 — 409
 * `customer-account-changed`) or a sales invoice's terms (area 3b — 409 `invoice-agreement-changed`). «پیغام خطای تغییر توسط کاربر دیگر نشان داده شود» is said of the first two, so
 * its one definition (`settlement-terms.steps.ts`) asserts the type this context names. Every
 * attempt that sends a version sets it: `settlement-terms.ts#attemptTheWrite` and
 * `invoice-conversion.ts#attemptToConvert` / `#attemptToUndo` `proforma`, every area-4 attempt
 * `customer-account`, every area-3b attempt `invoice`; the finance `Before` hook resets it to `proforma`.
 */
export type VersionedFinanceRecord =
  'proforma' | 'customer-account' | 'invoice';

const STALE_VERSION_REFUSALS: Record<VersionedFinanceRecord, string> = {
  proforma: 'proforma-changed',
  'customer-account': 'customer-account-changed',
  invoice: 'invoice-agreement-changed',
};

let record: VersionedFinanceRecord = 'proforma';

export const theLastVersionedWriteWasOn = (
  value: VersionedFinanceRecord,
): void => {
  record = value;
};

/** The problem type a stale version of that record is refused with. */
export const theStaleVersionRefusal = (): string =>
  STALE_VERSION_REFUSALS[record];
