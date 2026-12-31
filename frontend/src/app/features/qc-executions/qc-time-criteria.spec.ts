import { describe, expect, it } from 'vitest';

import { dashboardRangeOf, qcTimeCriteria } from './qc-time-criteria';

const SHIFTS = [{ date: '1405/07/01', name: 'صبح' }];
const FROM = '2026-09-22T20:30:00.000Z';
const TO = '2026-09-23T20:29:00.000Z';
const WHOLE_TO = '2026-09-23T20:29:59.999Z';

describe('qcTimeCriteria', () => {
  it('takes the last minute of a free range whole, both its bounds being inclusive', () => {
    expect(qcTimeCriteria({ kind: 'range', from: FROM, to: TO })).toEqual({
      from: FROM,
      to: WHOLE_TO,
    });
  });

  it('leaves an open bound open', () => {
    expect(qcTimeCriteria({ kind: 'range', from: FROM, to: undefined })).toEqual({ from: FROM });
    expect(qcTimeCriteria({ kind: 'range', from: undefined, to: TO })).toEqual({ to: WHOLE_TO });
  });

  it('is the shifts, whatever preset they came from, or nothing', () => {
    expect(qcTimeCriteria({ kind: 'shifts', shifts: SHIFTS, preset: 'previous-day' })).toEqual({
      shifts: SHIFTS,
    });
    expect(qcTimeCriteria(undefined)).toEqual({});
  });
});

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
