import { describe, expect, it } from 'vitest';

import { dashboardRangeOf } from './qc-time-criteria';

const SHIFTS = [{ date: '1405/07/01', name: 'صبح' }];
const FROM = '2026-09-22T20:30:00.000Z';
const TO = '2026-09-23T20:29:00.000Z';
const WHOLE_TO = '2026-09-23T20:29:59.999Z';

describe('dashboardRangeOf', () => {
  it('is the shifts or the two bounds, and left to the server without a filter', () => {
    expect(dashboardRangeOf({ kind: 'shifts', shifts: SHIFTS })).toEqual({ shifts: SHIFTS });
    expect(dashboardRangeOf({ kind: 'range', from: FROM, to: TO })).toEqual({
      from: FROM,
      to: WHOLE_TO,
    });
    expect(dashboardRangeOf(undefined)).toBeUndefined();
  });
});
