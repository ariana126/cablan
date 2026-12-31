import { endOfMinute } from 'date-fns';

import { formatJalaliDateTime } from '../../core/date/jalali-datetime';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { AppShiftPreset, AppShiftRef } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ActiveFilterChip } from '../active-filters/active-filter-chips';

/** What «بازه زمانی» filters by: a set of shifts, or a free range. */
export type AppTimeFilter =
  | {
      readonly kind: 'shifts';
      readonly shifts: readonly AppShiftRef[];
      /** The preset that resolved to these shifts; absent once they are picked by hand. */
      readonly preset?: AppShiftPreset;
    }
  | {
      readonly kind: 'range';
      /** ISO instants; at least one is set. */
      readonly from: string | undefined;
      readonly to: string | undefined;
    };

/** The filter's button and chip on the page that hosts it. */
export const TIME_FILTER_FIELD = { key: 'time', label: 'بازه زمانی' } as const;

export const SHIFT_PRESET_LABELS: Readonly<Record<AppShiftPreset, string>> = {
  current: 'شیفت جاری',
  previous: 'شیفت قبلی',
  'previous-day': 'روز قبلی',
  'previous-week': 'هفته قبلی',
  'previous-month': 'ماه قبلی',
};

/** More shifts than this are counted rather than named. */
const NAMED_SHIFTS = 3;

/** «شب ۱۴۰۵/۱۰/۱۶»: the shift's name, and the date of the day it belongs to. */
export const shiftLabel = ({ name, date }: AppShiftRef): string =>
  toPersianDigits(`${name} ${date}`);

/** The first and last dates of the shifts, whatever their order; `undefined` without any. */
export const dateSpan = (
  shifts: readonly AppShiftRef[],
): { readonly first: string; readonly last: string } | undefined => {
  const dates = shifts.map(({ date }) => date).sort();
  return dates.length === 0 ? undefined : { first: dates[0], last: dates[dates.length - 1] };
};

/** The filter as a request narrows by it: its shifts, or its bounds; nothing without one. */
export const timeFilterCriteria = (
  filter: AppTimeFilter | undefined,
): {
  readonly shifts?: readonly AppShiftRef[];
  readonly from?: string;
  readonly to?: string;
} => {
  switch (filter?.kind) {
    case 'shifts':
      return { shifts: filter.shifts };
    case 'range':
      return { from: filter.from, to: filter.to };
    case undefined:
      return {};
  }
};

/**
 * The same for a read whose `to` is inclusive. A time is picked to the minute, so the last minute is
 * sent whole: what happened at 23:59:30 is in a range that ends at 23:59.
 */
export const inclusiveTimeCriteria = (
  filter: AppTimeFilter | undefined,
): ReturnType<typeof timeFilterCriteria> => {
  const criteria = timeFilterCriteria(filter);
  return criteria.to === undefined
    ? criteria
    : { ...criteria, to: endOfMinute(new Date(criteria.to)).toISOString() };
};

/** What the filter's button counts: its shifts, or one for a range; 0 without a filter. */
export const timeFilterCount = (filter: AppTimeFilter | undefined): number => {
  switch (filter?.kind) {
    case 'shifts':
      return filter.shifts.length;
    case 'range':
      return 1;
    case undefined:
      return 0;
  }
};

/** «بازه زمانی: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸», the filter in words. */
export const timeFilterChipLabel = (filter: AppTimeFilter): string =>
  `${TIME_FILTER_FIELD.label}: ${valueLabel(filter)}`;

/** The one chip of the filter, for a page's `app-active-filters`. */
export const timeFilterChip = (filter: AppTimeFilter): ActiveFilterChip => ({
  id: TIME_FILTER_FIELD.key,
  filterKey: TIME_FILTER_FIELD.key,
  filterValue: undefined,
  column: TIME_FILTER_FIELD.label,
  value: valueLabel(filter),
  removeLabel: `حذف فیلتر ${timeFilterChipLabel(filter)}`,
});

const valueLabel = (filter: AppTimeFilter): string => {
  if (filter.kind === 'range') {
    return rangeLabel(filter.from, filter.to);
  }
  const { preset, shifts } = filter;
  switch (preset) {
    case undefined:
      return shiftsLabel(shifts);
    case 'current':
    case 'previous':
      return `${SHIFT_PRESET_LABELS[preset]} (${shiftsLabel(shifts)})`;
    default:
      return SHIFT_PRESET_LABELS[preset];
  }
};

const shiftsLabel = (shifts: readonly AppShiftRef[]): string => {
  const span = dateSpan(shifts);
  if (span === undefined || shifts.length <= NAMED_SHIFTS) {
    return shifts.map(shiftLabel).join('، ');
  }
  return toPersianDigits(`${shifts.length} شیفت از ${span.first} تا ${span.last}`);
};

const rangeLabel = (from: string | undefined, to: string | undefined): string => {
  if (from !== undefined && to !== undefined) {
    return `${instantLabel(from)} تا ${instantLabel(to)}`;
  }
  return from === undefined ? `تا ${instantLabel(to)}` : `از ${instantLabel(from)}`;
};

const instantLabel = (iso: string | undefined): string =>
  iso === undefined ? '' : formatJalaliDateTime(new Date(iso));
