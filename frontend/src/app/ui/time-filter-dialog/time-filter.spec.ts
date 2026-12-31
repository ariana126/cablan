import { describe, expect, it } from 'vitest';

import { AppShiftRef } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { AppTimeFilter, timeFilterChip, timeFilterChipLabel, timeFilterCount } from './time-filter';

const night = (day: number): AppShiftRef => ({ date: `1405/10/${day}`, name: 'شب' });

/** 1405/10/16 08:00 and 1405/10/17 20:00 on the viewer's clock. */
const FROM = new Date(2027, 0, 6, 8).toISOString();
const TO = new Date(2027, 0, 7, 20).toISOString();

const range = (from?: string, to?: string): AppTimeFilter => ({ kind: 'range', from, to });

describe('timeFilterChipLabel', () => {
  it('names up to three shifts', () => {
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16), night(18)] })).toBe(
      'زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸',
    );
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16), night(17), night(18)] })).toBe(
      'زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۷، شب ۱۴۰۵/۱۰/۱۸',
    );
  });

  it('counts more than three, between their first and last dates', () => {
    const shifts = [night(18), night(16), night(20), night(17)];

    expect(timeFilterChipLabel({ kind: 'shifts', shifts })).toBe(
      'زمان: ۴ شیفت از ۱۴۰۵/۱۰/۱۶ تا ۱۴۰۵/۱۰/۲۰',
    );
  });

  it('says what a one-shift preset resolved to', () => {
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(16)], preset: 'current' })).toBe(
      'زمان: شیفت جاری (شب ۱۴۰۵/۱۰/۱۶)',
    );
    expect(timeFilterChipLabel({ kind: 'shifts', shifts: [night(15)], preset: 'previous' })).toBe(
      'زمان: شیفت قبل (شب ۱۴۰۵/۱۰/۱۵)',
    );
  });

  it('names a preset of days alone', () => {
    const label = (preset: 'today' | 'last-7-days' | 'last-30-days') =>
      timeFilterChipLabel({ kind: 'shifts', shifts: [night(16)], preset });

    expect(label('today')).toBe('زمان: امروز');
    expect(label('last-7-days')).toBe('زمان: ۷ روز گذشته');
    expect(label('last-30-days')).toBe('زمان: ۳۰ روز گذشته');
  });

  it('writes the bounds a range has', () => {
    expect(timeFilterChipLabel(range(FROM, TO))).toBe('زمان: ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰ تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰');
    expect(timeFilterChipLabel(range(FROM))).toBe('زمان: از ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰');
    expect(timeFilterChipLabel(range(undefined, TO))).toBe('زمان: تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰');
  });
});

describe('timeFilterCount', () => {
  it('is the number of shifts, or one for a range', () => {
    expect(timeFilterCount({ kind: 'shifts', shifts: [night(16), night(18)] })).toBe(2);
    expect(timeFilterCount(range(FROM))).toBe(1);
  });
});

describe('timeFilterChip', () => {
  it('is one chip for the whole filter, which reads as its label', () => {
    const filter: AppTimeFilter = { kind: 'shifts', shifts: [night(16), night(18)] };

    const chip = timeFilterChip(filter);

    expect(`${chip.column}: ${chip.value}`).toBe(timeFilterChipLabel(filter));
    expect(chip.removeLabel).toBe('حذف فیلتر زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸');
  });
});
