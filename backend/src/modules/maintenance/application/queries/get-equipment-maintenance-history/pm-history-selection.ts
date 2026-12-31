import { TimeWindow } from '@framework/application';
import { CalendarDate } from '@maintenance/domain/value/calendar-date.vo';
import { CalendarDateRange } from '@maintenance/domain/value/calendar-date-range.vo';

/**
 * The part of an equipment's PM history asked for. A job is judged by the
 * instant it was performed; a due date has no time of day, so it is judged by
 * its day.
 */
export type PmHistorySelection =
  | {
      readonly kind: 'windows';
      /** Half-open: a job at a window's end is not in it. */
      readonly windows: readonly TimeWindow[];
      /** The dates of the chosen shifts, whatever their times. */
      readonly dueDates: readonly CalendarDate[];
    }
  | {
      readonly kind: 'range';
      /** Inclusive, as `to` is. */
      readonly from: Date;
      readonly to: Date;
      readonly days: CalendarDateRange;
    };

export function keepsJob(
  selection: PmHistorySelection,
  performedAt: Date,
): boolean {
  if (selection.kind === 'range') {
    return selection.from <= performedAt && performedAt <= selection.to;
  }
  return selection.windows.some(
    ({ start, end }) => start <= performedAt && performedAt < end,
  );
}

export function keepsDueDate(
  selection: PmHistorySelection,
  dueDate: CalendarDate,
): boolean {
  if (selection.kind === 'range') {
    return selection.days.contains(dueDate);
  }
  return selection.dueDates.some((chosen) => chosen.equals(dueDate));
}

/**
 * The days that hold every due date `selection` keeps, or `null` when it keeps
 * none — the range missed occurrences are computed for before `keepsDueDate`
 * narrows them.
 */
export function dueDateSpan(
  selection: PmHistorySelection,
): CalendarDateRange | null {
  if (selection.kind === 'range') {
    return selection.days;
  }
  const oldestFirst = selection.dueDates.toSorted((left, right) =>
    right.daysUntil(left),
  );
  const first = oldestFirst.at(0);
  const last = oldestFirst.at(-1);
  return first && last ? CalendarDateRange.between(first, last) : null;
}
