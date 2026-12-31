import { describe, expect, it } from 'vitest';

import { appliedRangeLabel } from './qc-dashboard-range';

describe('appliedRangeLabel', () => {
  it('states the applied range in Jalali dates on Tehran’s clock', () => {
    expect(appliedRangeLabel('2026-09-22T20:30:00.000Z', '2026-09-23T20:29:59.999Z')).toBe(
      'بازه اعمال‌شده: ۱۴۰۵/۰۷/۰۱ ۰۰:۰۰ تا ۱۴۰۵/۰۷/۰۱ ۲۳:۵۹ (به وقت تهران)',
    );
  });
});
