import { describe, expect, it } from 'vitest';

import { NO_QC_HISTORY_FILTER, toQcExecutionFilters } from './qc-history-filters';

describe('toQcExecutionFilters', () => {
  it('asks for everything when nothing is chosen', () => {
    expect(toQcExecutionFilters(NO_QC_HISTORY_FILTER)).toEqual({});
  });

  it('sends the chosen shifts', () => {
    const shifts = [{ date: '1405/07/01', name: 'صبح' }];

    expect(
      toQcExecutionFilters({ ...NO_QC_HISTORY_FILTER, timeFilter: { kind: 'shifts', shifts } }),
    ).toEqual({ shifts });
  });

  it('sends a free range with its last minute whole, an open end left open', () => {
    const to = '2026-09-24T20:29:00.000Z';

    expect(
      toQcExecutionFilters({
        ...NO_QC_HISTORY_FILTER,
        timeFilter: { kind: 'range', from: undefined, to },
      }),
    ).toEqual({ to: '2026-09-24T20:29:59.999Z' });
  });

  it('sends the chosen equipment, activity and recorder, and the tracking number trimmed', () => {
    expect(
      toQcExecutionFilters({
        ...NO_QC_HISTORY_FILTER,
        equipmentId: 'e1',
        activityId: 'q1',
        performedById: 'u1',
        trackingNumber: ' TR-1 ',
      }),
    ).toEqual({ equipmentId: 'e1', activityId: 'q1', performedById: 'u1', trackingNumber: 'TR-1' });
  });
});
