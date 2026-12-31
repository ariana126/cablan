import { describe, expect, it } from 'vitest';

import { AppShiftRef } from '../../core/shift-scheduling/shift-scheduling-gateway';
import {
  AppTimeFilter,
  inclusiveTimeCriteria,
  timeFilterChip,
  timeFilterChipLabel,
  timeFilterCount,
} from './time-filter';

const night = (day: number): AppShiftRef => ({ date: `1405/10/${day}`, name: 'شب' });

/** 1405/10/16 08:00 and 1405/10/17 20:00 on the viewer's clock. */
const FROM = new Date(2027, 0, 6, 8).toISOString();
const TO = new Date(2027, 0, 7, 20).toISOString();

const range = (from?: string, to?: string): AppTimeFilter => ({ kind: 'range', from, to });

describe('timeFilterChipLabel', () => {
  it('names up to three shifts', () => {
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16), night(18)] })).toBe(
      'بازه زمانی: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸',
    );
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16), night(17), night(18)] })).toBe(
      'بازه زمانی: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۷، شب ۱۴۰۵/۱۰/۱۸',
    );
  });

  it('counts more than three, between their first and last dates', () => {
    const shifts = [night(18), night(16), night(20), night(17)];

    expect(timeFilterChipLabel({ kind: 'shifts', shifts })).toBe(
      'بازه زمانی: ۴ شیفت از ۱۴۰۵/۱۰/۱۶ تا ۱۴۰۵/۱۰/۲۰',
    );
  });

  it('says what a one-shift preset resolved to', () => {
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16)], preset: 'current' })).toBe(
      'بازه زمانی: شیفت جاری (شب ۱۴۰۵/۱۰/۱۶)',
    );
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(15)], preset: 'previous' })).toBe(
      'بازه زمانی: شیفت قبلی (شب ۱۴۰۵/۱۰/۱۵)',
    );
  });

  it('names a preset of days alone', () => {
    const label = (preset: 'previous-day' | 'previous-week' | 'previous-month') =>
      timeFilterChipLabel({ kind: 'shifts', shifts: [night(16)], preset });

    expect(label('previous-day')).toBe('بازه زمانی: روز قبلی');
    expect(label('previous-week')).toBe('بازه زمانی: هفته قبلی');
    expect(label('previous-month')).toBe('بازه زمانی: ماه قبلی');
  });

  it('writes the bounds a range has', () => {
    expect(timeFilterChipLabel(range(FROM, TO))).toBe(
      'بازه زمانی: ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰ تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰',
    );
    expect(timeFilterChipLabel(range(FROM))).toBe('بازه زمانی: از ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰');
    expect(timeFilterChipLabel(range(undefined, TO))).toBe('بازه زمانی: تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰');
  });
});

describe('timeFilterCount', () => {
  it('is the number of shifts, or one for a range', () => {
    expect(timeFilterCount({ kind: 'shifts', shifts: [night(16), night(18)] })).toBe(2);
    expect(timeFilterCount(range(FROM))).toBe(1);
  });

  it('is none without a filter', () => {
    expect(timeFilterCount(undefined)).toBe(0);
  });
});

describe('timeFilterChip', () => {
  it('is one chip for the whole filter, which reads as its label', () => {
    const filter: AppTimeFilter = { kind: 'shifts', shifts: [night(16), night(18)] };

    const chip = timeFilterChip(filter);

    expect(`${chip.column}: ${chip.value}`).toBe(timeFilterChipLabel(filter));
    expect(chip.removeLabel).toBe('حذف فیلتر بازه زمانی: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸');
  });
});

describe('inclusiveTimeCriteria', () => {
  const SHIFTS = [night(16)];
  const WHOLE_TO = TO.replace(':00.000Z', ':59.999Z');

  it('takes the last minute of a free range whole, both its bounds being inclusive', () => {
    expect(inclusiveTimeCriteria(range(FROM, TO))).toEqual({ from: FROM, to: WHOLE_TO });
  });

  it('leaves an open bound open', () => {
    expect(inclusiveTimeCriteria(range(FROM))).toEqual({ from: FROM });
    expect(inclusiveTimeCriteria(range(undefined, TO))).toEqual({ to: WHOLE_TO });
  });

  it('is the shifts, whatever preset they came from, or nothing', () => {
    expect(
      inclusiveTimeCriteria({ kind: 'shifts', shifts: SHIFTS, preset: 'previous-day' }),
    ).toEqual({ shifts: SHIFTS });
    expect(inclusiveTimeCriteria(undefined)).toEqual({});
  });
});
