import { TZDate } from '@date-fns/tz';
import { ValueObject } from '@framework/domain';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** The zone finance's "today" is read in, wherever the server runs. */
export const FINANCE_TIME_ZONE = 'Asia/Tehran';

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

  /** The calendar date `instant` falls on in Tehran — what "today" means here. */
  static inTehranOf(instant: Date): CalendarDate {
    const local = new TZDate(instant.getTime(), FINANCE_TIME_ZONE);
    return CalendarDate.fromEpochDay(
      Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) /
        MS_PER_DAY,
    );
  }

  /** This date moved by whole days (back, when `days` is negative). */
  plusDays(days: number): CalendarDate {
    return CalendarDate.fromEpochDay(
      Date.parse(`${this.value}T00:00:00.000Z`) / MS_PER_DAY + days,
    );
  }

  private static fromEpochDay(epochDay: number): CalendarDate {
    return CalendarDate.fromString(
      new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10),
    );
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
