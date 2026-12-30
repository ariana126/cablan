import { tz } from '@date-fns/tz';
import { jalaliDateAndTime } from '@framework/domain';
import {
  addDays,
  differenceInCalendarDays,
  isValid,
  parse,
  startOfDay,
} from 'date-fns-jalali';

/** The factory's clock: every shift time and shift day is read on it. */
const TIME_ZONE = 'Asia/Tehran';
const IN_TEHRAN = { in: tz(TIME_ZONE) };

/** The same clock time `days` calendar days later, whatever the offset does. */
export function plusTehranDays(instant: Date, days: number): Date {
  return plain(addDays(instant, days, IN_TEHRAN));
}

/** Calendar days from the date of `from` to the date of `to`. */
export function tehranCalendarDaysBetween(from: Date, to: Date): number {
  return differenceInCalendarDays(to, from, IN_TEHRAN);
}

/**
 * The instant the clock reads `minutes` after midnight on the date of
 * `instant`; from 1440 on, that is on the next date.
 */
export function atTehranMinute(instant: Date, minutes: number): Date {
  const local = startOfDay(instant, IN_TEHRAN);
  local.setHours(0, minutes, 0, 0);
  return plain(local);
}

/** `1405/10/16`, in Latin digits. */
export function tehranJalaliDate(instant: Date): string {
  return jalaliDateAndTime(instant, TIME_ZONE).date;
}

/** `06:00`, in Latin digits. */
export function tehranClock(instant: Date): string {
  return jalaliDateAndTime(instant, TIME_ZONE).time;
}

/** The first instant of a Jalali date written `1405/10/16`. */
export function tehranMidnightOf(jalaliDate: string): Date {
  const midnight = parseJalaliDate(jalaliDate);
  if (!isValid(midnight)) {
    throw new Error(`Not an existing Jalali date: ${jalaliDate}`);
  }
  return plain(midnight);
}

/** Whether `text` is an existing Jalali date, `1405/10/16`. */
export function isJalaliDate(text: string): boolean {
  return isValid(parseJalaliDate(text));
}

/** Whether `text` is an existing Gregorian date, `2027-01-06`. */
export function isCalendarDate(text: string): boolean {
  const date = new Date(`${text}T12:00:00Z`);
  return isValid(date) && date.toISOString().startsWith(`${text}T`);
}

/** The Jalali date (`1405/10/16`) of a Gregorian one (`2027-01-06`). */
export function jalaliDateOf(calendarDate: string): string {
  if (!isCalendarDate(calendarDate)) {
    throw new Error(`Not an existing calendar date: ${calendarDate}`);
  }
  // Noon in Greenwich is on the same date in Tehran, whatever its offset.
  return tehranJalaliDate(new Date(`${calendarDate}T12:00:00Z`));
}

/** An invalid date where the text names none. */
function parseJalaliDate(text: string): Date {
  return parse(text, 'yyyy/MM/dd', new Date(0), IN_TEHRAN);
}

/** A plain `Date`, not date-fns' zoned subclass of it. */
function plain(date: Date): Date {
  return new Date(date);
}
