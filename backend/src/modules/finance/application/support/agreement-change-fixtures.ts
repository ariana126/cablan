import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { LinkKind } from '@finance/domain/value/proforma-link';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

import {
  accountSettling,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
} from './account-fixtures';
import { CONVERSION_PROFORMA } from './conversion-fixtures';

// Area 7b's specs share the design's example: 1405090801 (`ref-1`, area 3's
// pro-forma of 100,000,000 with a prepayment of 30,000,000) and the same
// customer's newer ones.

/** 1405100501, 80,000,000: what replaces, or adds to, 1405090801. */
export const NEXT_PROFORMA: ProformaSummary = {
  ...CONVERSION_PROFORMA,
  reference: 'ref-2',
  number: '1405100501',
  date: CalendarDate.fromString('2026-12-26'),
  validUntil: null,
  finalAmount: 80_000_000n,
};

/** Another one of the same customer, of the same day. */
export const THIRD_PROFORMA: ProformaSummary = {
  ...NEXT_PROFORMA,
  reference: 'ref-3',
  number: '1405100502',
  finalAmount: 20_000_000n,
};

/** `record` with a link to `target`, by «یاشار», events released. */
export function linkedTo(
  record: ProformaStatus,
  kind: LinkKind,
  holder: ProformaSummary,
  target: ProformaSummary,
  at: Date,
): ProformaStatus {
  record.linkTo(
    record.version(),
    kind,
    target.reference,
    target.number,
    'تغییر سایز کابل',
    { proforma: holder, by: { userId: 'user-0', name: 'یاشار' }, at },
  );
  record.releaseEvents();
  return record;
}

/** The customer's account with 20,000,000 of receipt 520 on `record`'s prepayment. */
export function accountPaying(
  record: ProformaStatus,
  at: Date,
): CustomerAccount {
  return accountSettling(
    prepaymentOf(record),
    20_000_000n,
    at,
    CUSTOMER_CODE,
    undefined,
    deposit('520', 20_000_000n),
  );
}
