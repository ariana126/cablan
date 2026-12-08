import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

/** Injection token of the `FinanceStartDates` port. */
export const FINANCE_START_DATES = Symbol('FinanceStartDates');

/**
 * Where finance's start date comes from (`FINANCE_START_DATE`, ADR 0012).
 * Asked on every read, never cached by a caller: the test stack moves it
 * between scenarios.
 */
export interface FinanceStartDates {
  current(): FinanceStartDate;
}
