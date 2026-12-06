import { describe, expect, it } from 'vitest';

import {
  formatQcDuration,
  formatQcGap,
  formatQcInterval,
  NO_GAP,
  NO_PREVIOUS_EXECUTION,
} from './qc-interval';

describe('formatQcInterval', () => {
  it('joins the non-zero day, hour and minute parts with « و », in Persian digits', () => {
    expect(formatQcInterval(24 * 60 + 3 * 60 + 20)).toBe('۱ روز و ۳ ساعت و ۲۰ دقیقه');
  });

  it('leaves out the parts that are zero', () => {
    expect(formatQcInterval(120)).toBe('۲ ساعت');
    expect(formatQcInterval(2 * 24 * 60 + 5)).toBe('۲ روز و ۵ دقیقه');
  });

  it('reads a zero interval as «۰ دقیقه», never as blank', () => {
    expect(formatQcInterval(0)).toBe('۰ دقیقه');
  });

  it('says there was no earlier execution when the API sends none', () => {
    expect(formatQcInterval(null)).toBe(NO_PREVIOUS_EXECUTION);
    expect(NO_PREVIOUS_EXECUTION).toBe('بدون سابقه قبلی');
  });

  it('does not group a long run of days, which is a count, not an identifier', () => {
    expect(formatQcInterval(1234 * 24 * 60)).toBe('۱٬۲۳۴ روز');
  });
});

describe('formatQcDuration', () => {
  it('words whole minutes as the interval does', () => {
    expect(formatQcDuration(24 * 60 + 3 * 60 + 20)).toBe('۱ روز و ۳ ساعت و ۲۰ دقیقه');
    expect(formatQcDuration(0)).toBe('۰ دقیقه');
  });
});

describe('formatQcGap', () => {
  it('words a dashboard gap as the interval does', () => {
    expect(formatQcGap(125)).toBe('۲ ساعت و ۵ دقیقه');
  });

  it('says the gap cannot be computed when the API sends none (fewer than two visits)', () => {
    expect(formatQcGap(null)).toBe(NO_GAP);
    expect(NO_GAP).toBe('قابل محاسبه نیست');
  });
});
