import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

/** `FINANCE_START_DATE`, as read at boot — every stack but the test one. */
export class ConfiguredFinanceStartDates implements FinanceStartDates {
  constructor(private readonly start: FinanceStartDate) {}

  current(): FinanceStartDate {
    return this.start;
  }
}
