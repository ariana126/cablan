/**
 * Which record the last finance «تلاش …» wrote with a version it had read: a pro-forma (areas 2 and
 * 3 — a stale `expectedVersion` is 409 `proforma-changed`) or a customer's account (area 4 — 409
 * `customer-account-changed`). «پیغام خطای تغییر توسط کاربر دیگر نشان داده شود» is said of both, so
 * its one definition (`settlement-terms.steps.ts`) asserts the type this context names. Every
 * attempt that sends a version sets it: `settlement-terms.ts#attemptTheWrite` and
 * `invoice-conversion.ts#attemptToConvert` / `#attemptToUndo` `proforma`, every area-4 attempt
 * `customer-account`; the finance `Before` hook resets it to `proforma`.
 */
export type VersionedFinanceRecord = 'proforma' | 'customer-account';

let record: VersionedFinanceRecord = 'proforma';

export const theLastVersionedWriteWasOn = (
  value: VersionedFinanceRecord,
): void => {
  record = value;
};

/** The problem type a stale version of that record is refused with. */
export const theStaleVersionRefusal = (): string =>
  record === 'customer-account'
    ? 'customer-account-changed'
    : 'proforma-changed';
