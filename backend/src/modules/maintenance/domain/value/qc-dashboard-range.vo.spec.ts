import { InvalidQcDashboardRange } from '@maintenance/domain/exceptions/invalid-qc-dashboard-range.exception';

import { QcDashboardRange } from './qc-dashboard-range.vo';

const NOW = new Date('2026-09-25T16:30:00.000Z');
const MORNING = new Date('2026-09-23T04:30:00.000Z');
const EVENING = new Date('2026-09-23T16:30:00.000Z');

const nothing = { period: null, from: null, to: null };

function refusalOf(asked: Parameters<typeof QcDashboardRange.asked>[0]) {
  try {
    QcDashboardRange.asked(asked, NOW);
  } catch (error) {
    return error as unknown;
  }
  throw new Error('the range was accepted');
}

describe('QcDashboardRange', () => {
  it('is the last 24 hours up to now when nothing is asked for', () => {
    const sut = QcDashboardRange.asked(nothing, NOW);

    expect([sut.from, sut.to]).toEqual([
      new Date('2026-09-24T16:30:00.000Z'),
      NOW,
    ]);
  });

  it.each([
    ['24h', '2026-09-24T16:30:00.000Z'],
    ['7d', '2026-09-18T16:30:00.000Z'],
    ['30d', '2026-08-26T16:30:00.000Z'],
  ] as const)('is the last %s up to now', (period, from) => {
    const sut = QcDashboardRange.asked({ ...nothing, period }, NOW);

    expect([sut.from, sut.to]).toEqual([new Date(from), NOW]);
  });

  it('is the range asked for, both ends kept', () => {
    const sut = QcDashboardRange.asked(
      { ...nothing, from: MORNING, to: EVENING },
      NOW,
    );

    expect([sut.from, sut.to]).toEqual([MORNING, EVENING]);
  });

  it('takes a range of one instant', () => {
    const sut = QcDashboardRange.asked(
      { ...nothing, from: MORNING, to: MORNING },
      NOW,
    );

    expect([sut.from, sut.to]).toEqual([MORNING, MORNING]);
  });

  it.each([
    ['from', { from: MORNING }],
    ['to', { to: EVENING }],
    ['from and to', { from: MORNING, to: EVENING }],
  ])('refuses a period given with %s, on the period', (_, bounds) => {
    const refusal = refusalOf({ ...nothing, period: '24h', ...bounds });

    expect(refusal).toBeInstanceOf(InvalidQcDashboardRange);
    expect(refusal).toMatchObject({ field: 'period' });
  });

  it.each([
    ['to', { from: MORNING }],
    ['from', { to: EVENING }],
  ])('refuses a range without %s, on the missing one', (missing, bound) => {
    expect(refusalOf({ ...nothing, ...bound })).toMatchObject({
      field: missing,
    });
  });

  it('refuses a range starting after it ends, on its start', () => {
    expect(refusalOf({ ...nothing, from: EVENING, to: MORNING })).toMatchObject(
      {
        field: 'from',
        message:
          'from must not be after to (2026-09-23T16:30:00.000Z – 2026-09-23T04:30:00.000Z)',
      },
    );
  });
});
