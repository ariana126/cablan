import { describe, expect, it } from 'vitest';

import { inspectorProfile } from './qc-inspector-profile';
import { visit } from './testing/qc-dashboard';

// Newest first, as the API sends them: two inspectors, three pieces of equipment.
const VISITS = [
  visit({
    visitId: 's4',
    equipmentId: 'e2',
    equipmentName: 'بریدر 1',
    performedAt: '2026-09-23T09:15:00.000Z',
    trackingNumber: 'TR-103',
    executions: [
      { executionId: 'x5', activityId: 'q2', activityName: 'بازرسی ظاهری', notes: null },
      { executionId: 'x6', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: null },
    ],
  }),
  visit({
    visitId: 's3',
    performedById: 'u2',
    performedByName: 'رحیمی',
    performedAt: '2026-09-23T08:00:00.000Z',
  }),
  visit({ visitId: 's2', performedAt: '2026-09-23T07:00:00.000Z', trackingNumber: 'TR-101' }),
  visit({ visitId: 's1', performedAt: '2026-09-23T05:00:00.000Z', trackingNumber: 'TR-100' }),
];

describe('inspectorProfile', () => {
  const profile = inspectorProfile(VISITS, 'u1');

  it('keeps only the inspector’s own visits, newest first, each with the gap to their previous one', () => {
    expect(
      profile.visits.map(({ visit: { visitId }, minutesSincePrevious }) => [
        visitId,
        minutesSincePrevious,
      ]),
    ).toEqual([
      ['s4', 135],
      ['s2', 120],
      ['s1', null],
    ]);
  });

  it('floors a gap to whole minutes, as the API does', () => {
    const seconds = [
      visit({ visitId: 'later', performedAt: '2026-09-23T07:02:50.000Z' }),
      visit({ visitId: 'earlier', performedAt: '2026-09-23T07:00:00.000Z' }),
    ];

    expect(inspectorProfile(seconds, 'u1').visits[0].minutesSincePrevious).toBe(2);
  });

  it('counts the visits and activities per equipment inspected, most visited first', () => {
    expect(profile.equipment).toEqual([
      {
        equipmentId: 'e1',
        equipmentName: 'اکسترودر 1',
        visitCount: 2,
        activityCount: 2,
        lastVisitAt: '2026-09-23T07:00:00.000Z',
      },
      {
        equipmentId: 'e2',
        equipmentName: 'بریدر 1',
        visitCount: 1,
        activityCount: 2,
        lastVisitAt: '2026-09-23T09:15:00.000Z',
      },
    ]);
  });

  it('counts each kind of activity recorded, most recorded first', () => {
    expect(profile.activities).toEqual([
      { activityId: 'q1', activityName: 'بازرسی ابعادی', count: 3 },
      { activityId: 'q2', activityName: 'بازرسی ظاهری', count: 1 },
    ]);
  });

  it('lists each tracking number once, newest first', () => {
    expect(profile.trackingNumbers).toEqual(['TR-103', 'TR-101', 'TR-100']);
  });

  it('is empty for an inspector with no visit', () => {
    expect(inspectorProfile(VISITS, 'nobody')).toEqual({
      visits: [],
      equipment: [],
      activities: [],
      trackingNumbers: [],
    });
  });
});
