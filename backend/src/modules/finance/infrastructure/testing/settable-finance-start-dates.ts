import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

/**
 * The test stack's start date: `FINANCE_START_DATE` until a test runner
 * replaces it (`PUT /testing/finance/start-date`), back to it after a
 * truncate. The value is replaced whole, never changed in place.
 */
export class SettableFinanceStartDates implements FinanceStartDates {
  private start: FinanceStartDate;

  constructor(private readonly configured: FinanceStartDate) {
    this.start = configured;
  }

  replaceWith(start: FinanceStartDate): void {
    this.start = start;
  }

  reset(): void {
    this.start = this.configured;
  }

  current(): FinanceStartDate {
    return this.start;
  }
}
