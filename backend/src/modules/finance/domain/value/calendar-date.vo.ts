import { ValueObject } from '@framework/domain';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A Gregorian calendar date with no time of day — a pro-forma's date or its
 * validity — carried as ISO `YYYY-MM-DD`, in years 0001–9999. Finance's own
 * copy of the convention `maintenance` follows, since no module imports
 * another; it holds only what finance needs.
 */
export class CalendarDate extends ValueObject {
  private constructor(private readonly value: string) {
    super();
  }

  static fromString(value: string): CalendarDate {
    const match = ISO_DATE.exec(value);
    if (!match) {
      throw new Error(`Not an ISO calendar date: ${value}`);
    }
    const [, year, month, day] = match.map(Number);
    // `setUTCFullYear`, not `Date.UTC`, which reads years 0–99 as 1900–1999.
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (
      year < 1 ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error(`Not an existing calendar date: ${value}`);
    }
    return new CalendarDate(value);
  }

  isBefore(other: CalendarDate): boolean {
    return this.value < other.value;
  }

  isAfter(other: CalendarDate): boolean {
    return this.value > other.value;
  }

  asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
