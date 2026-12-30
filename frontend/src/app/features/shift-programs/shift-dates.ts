import { format } from 'date-fns-jalali';

import { tehranWallClock } from '../../core/date/tehran-wall-clock';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { AppShift, AppShiftDay } from '../../core/shift-scheduling/shift-scheduling-gateway';

/** «شنبه ۱۴۰۵/۱۰/۱۲» — a date with its weekday, read from the date's local fields. */
export function weekdayAndDate(date: Date): string {
  return toPersianDigits(format(date, 'EEEE yyyy/MM/dd'));
}

/** The weekday and date a shift day starts on, in Tehran. */
export function shiftDayName(day: AppShiftDay): string {
  return weekdayAndDate(tehranWallClock(day.startsAt));
}

/** «۰۶:۰۰ تا ۱۸:۰۰». */
export function hours({ from, to }: Pick<AppShift, 'from' | 'to'>): string {
  return toPersianDigits(`${from} تا ${to}`);
}
