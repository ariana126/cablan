import { ValueObject } from '@framework/domain';

import { CalendarDate } from './calendar-date.vo';

/**
 * The day finance begins (`FINANCE_START_DATE`, ADR 0012): nothing in the
 * sales data dated before it exists for finance. Obligations from before it
 * are entered by hand at go-live.
 */
export class FinanceStartDate extends ValueObject {
  private constructor(private readonly day: CalendarDate) {
    super();
  }

  static fromString(value: string): FinanceStartDate {
    return new FinanceStartDate(CalendarDate.fromString(value));
  }

  /** Whether `date` is on or after the start — finance's to see. */
  includes(date: CalendarDate): boolean {
    return !date.isBefore(this.day);
  }

  asString(): string {
    return this.day.asString();
  }
}
