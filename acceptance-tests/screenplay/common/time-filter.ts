import { d, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { Click } from '@serenity-js/web';
import { TimeFilterDialog } from '../ui/time-filter-dialog';
import { isGone } from './is-gone';
import { toPersianDigits } from './persian-digits';
import { PickJalaliDateTime } from './pick-jalali-date-time';
import { WaitUntil } from './polling';

/**
 * Sets a page's «بازه زمانی» filter on the page the actor is on. Both tasks end when the dialog has
 * closed; waiting for the filtered list is the caller's, which knows its page.
 */

/** «صبح 1403/04/01، صبح 1403/05/01» as its shifts, «<name> <date>» each. */
export const parseShiftList = (text: string): string[] =>
  text
    .split('،')
    .map((label) => label.trim())
    .filter((label) => label !== '');

const OpenTheTimeFilter = (): Task =>
  Task.where(
    '#actor opens the time filter',
    WaitUntil(TimeFilterDialog.openButton(), isPresent()),
    Click.on(TimeFilterDialog.openButton()),
    WaitUntil(TimeFilterDialog.applyButton(), isPresent()),
  );

const ApplyTheTimeFilter = (): Task =>
  Task.where(
    '#actor applies the time filter',
    Click.on(TimeFilterDialog.applyButton()),
    WaitUntil(TimeFilterDialog.dialog(), isGone()),
  );

/** Shows the shift's day alone and ticks its chip. */
const TickTheShift = (label: string): Task => {
  const split = label.lastIndexOf(' ');
  const date = label.slice(split + 1);
  const chip = TimeFilterDialog.shiftChip(
    toPersianDigits(date),
    label.slice(0, split),
  );
  return Task.where(
    d`#actor ticks the shift «${label}»`,
    PickJalaliDateTime.dateOf(date).in(TimeFilterDialog.fromDay()),
    PickJalaliDateTime.dateOf(date).in(TimeFilterDialog.toDay()),
    WaitUntil(chip, isPresent()),
    Click.on(chip),
  );
};

export const FilterByShifts = {
  /** Each label is «<name> <date>», the date Jalali «YYYY/MM/DD». */
  using: (labels: string[]): Task =>
    Task.where(
      d`#actor filters by the shifts ${labels.join('، ')}`,
      OpenTheTimeFilter(),
      ...labels.map(TickTheShift),
      ApplyTheTimeFilter(),
    ),
};

/** «بازهٔ دلخواه», as the toggle reads. */
const FREE_RANGE = 'باز\u0647\u0654 دلخواه';

export const FilterByFreeRange = {
  /** Jalali «YYYY/MM/DD HH:mm»; `null` leaves that bound open. */
  using: (from: string | null, to: string | null): Task =>
    Task.where(
      d`#actor filters by the free range from ${from ?? 'the start'} to ${to ?? 'now'}`,
      OpenTheTimeFilter(),
      Click.on(TimeFilterDialog.modeChoice(FREE_RANGE)),
      WaitUntil(TimeFilterDialog.rangeFrom().openCalendarButton(), isPresent()),
      ...(from === null
        ? []
        : [PickJalaliDateTime.of(from).in(TimeFilterDialog.rangeFrom())]),
      ...(to === null
        ? []
        : [PickJalaliDateTime.of(to).in(TimeFilterDialog.rangeTo())]),
      ApplyTheTimeFilter(),
    ),
};
