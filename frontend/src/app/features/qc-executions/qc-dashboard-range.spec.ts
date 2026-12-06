import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import {
  CustomRangeModel,
  customRangeOf,
  customRangeSchema,
  appliedRangeLabel,
} from './qc-dashboard-range';

const errorsOf = (model: CustomRangeModel) =>
  TestBed.runInInjectionContext(() => {
    const range = form(signal(model), customRangeSchema);
    return {
      from: range
        .from()
        .errors()
        .map((error) => error.message),
      to: range
        .to()
        .errors()
        .map((error) => error.message),
      valid: range().valid(),
    };
  });

describe('customRangeSchema', () => {
  it('asks for both bounds', () => {
    expect(errorsOf({ from: null, to: null })).toEqual({
      from: ['آغاز بازه را انتخاب کنید.'],
      to: ['پایان بازه را انتخاب کنید.'],
      valid: false,
    });
  });

  it('refuses an end before the start, under the end', () => {
    const at = new Date(2026, 8, 23, 8, 30);

    expect(errorsOf({ from: at, to: new Date(2026, 8, 23, 8, 29) }).to).toEqual([
      'زمان پایان نباید پیش از زمان شروع باشد.',
    ]);
  });

  it('accepts a start and end in the same minute, both ends being inclusive', () => {
    const at = new Date(2026, 8, 23, 8, 30);

    expect(errorsOf({ from: at, to: new Date(at) }).valid).toBe(true);
  });

  it('accepts an end after the start', () => {
    expect(
      errorsOf({ from: new Date(2026, 8, 23, 8, 0), to: new Date(2026, 8, 23, 8, 1) }).valid,
    ).toBe(true);
  });
});

describe('customRangeOf', () => {
  it('sends the picked Tehran times as inclusive instants, the end minute taken whole', () => {
    expect(
      customRangeOf({ from: new Date(2026, 8, 23, 0, 0), to: new Date(2026, 8, 23, 23, 59) }),
    ).toEqual({ from: '2026-09-22T20:30:00.000Z', to: '2026-09-23T20:29:59.999Z' });
  });
});

describe('appliedRangeLabel', () => {
  it('states the applied range in Jalali dates on Tehran’s clock', () => {
    expect(appliedRangeLabel('2026-09-22T20:30:00.000Z', '2026-09-23T20:29:59.999Z')).toBe(
      'بازه اعمال‌شده: ۱۴۰۵/۰۷/۰۱ ۰۰:۰۰ تا ۱۴۰۵/۰۷/۰۱ ۲۳:۵۹ (به وقت تهران)',
    );
  });
});
