import {
  endOfMonth as endOfJalaliMonth,
  startOfMonth as startOfJalaliMonth,
} from 'date-fns-jalali';

import { SalesPlanRangeInvalid } from '../exceptions/sales-plan-range-invalid.exception';
import { SalesPlanRangeTooLong } from '../exceptions/sales-plan-range-too-long.exception';
import { CalendarDate } from './calendar-date.vo';

/** What the sales plan's rows are (area 6, design §4.3): Jalali months, or days. */
export const PLAN_PERIOD_UNITS = ['month', 'day'] as const;
export type PlanPeriodUnit = (typeof PLAN_PERIOD_UNITS)[number];

/** One row's span, both ends in it. */
export interface PlanPeriod {
  readonly from: CalendarDate;
  readonly to: CalendarDate;
}

const LONGEST: Readonly<Record<PlanPeriodUnit, number>> = {
  month: 120,
  day: 366,
};

/** The Jalali month `date` falls in, first day to last. */
export function jalaliMonthOf(date: CalendarDate): PlanPeriod {
  const [year, month, day] = date.asString().split('-').map(Number);
  const local = new Date(year, month - 1, day);
  return {
    from: calendarDateOf(startOfJalaliMonth(local)),
    to: calendarDateOf(endOfJalaliMonth(local)),
  };
}

/**
 * The periods of the sales plan (area 6, design §4.3), in order, with no gap
 * — by month, whole Jalali months. `asked.from` left out is the first day of
 * this Jalali month. `asked.to` left out is, by day, the end of the start's
 * Jalali month and, by month, the month of `dataUntil` (the last amount's
 * date) or the start's own when that is no later — cut at 120 months, so a
 * date typed wrong in the sales data can't make a thousand rows. An asked
 * range that ends before it starts, or is longer than 120 months or 366
 * days, is refused.
 */
export function planPeriods(
  unit: PlanPeriodUnit,
  asked: { from: CalendarDate | null; to: CalendarDate | null },
  today: CalendarDate,
  dataUntil: CalendarDate | null,
): PlanPeriod[] {
  const from = asked.from ?? jalaliMonthOf(today).from;
  if (asked.to?.isBefore(from)) {
    throw new SalesPlanRangeInvalid(from.asString(), asked.to.asString());
  }
  const until =
    asked.to ?? (unit === 'day' ? jalaliMonthOf(from).to : (dataUntil ?? from));
  const periodOf = unit === 'month' ? jalaliMonthOf : dayOf;

  const periods = [periodOf(from)];
  let last = periods[0];
  while (last.to.isBefore(until)) {
    if (periods.length === LONGEST[unit]) {
      if (asked.to === null) break;
      throw new SalesPlanRangeTooLong(from.asString(), until.asString());
    }
    last = periodOf(last.to.plusDays(1));
    periods.push(last);
  }
  return periods;
}

function dayOf(date: CalendarDate): PlanPeriod {
  return { from: date, to: date };
}

/** The calendar date of a local `Date`, as `date-fns-jalali` answers one. */
function calendarDateOf(local: Date): CalendarDate {
  return CalendarDate.fromString(
    `${pad(local.getFullYear(), 4)}-${pad(local.getMonth() + 1, 2)}-${pad(local.getDate(), 2)}`,
  );
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}
