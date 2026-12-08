import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

/** `FinanceStartDates` for unit specs: the date it holds, until moved. */
export class FixedFinanceStartDates implements FinanceStartDates {
  constructor(private start: FinanceStartDate) {}

  moveTo(start: FinanceStartDate): void {
    this.start = start;
  }

  current(): FinanceStartDate {
    return this.start;
  }
}
