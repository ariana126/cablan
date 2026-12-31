import {
  AppQcDashboard,
  AppQcDashboardEquipment,
  AppQcDashboardIssue,
  AppQcDashboardVisit,
} from '../../../core/qc/qc-executions-gateway';

/** A visit for specs; every field overridable. */
export const visit = (overrides: Partial<AppQcDashboardVisit> = {}): AppQcDashboardVisit => ({
  visitId: 's1',
  equipmentId: 'e1',
  equipmentName: 'اکسترودر 1',
  performedById: 'u1',
  performedByName: 'نیکروش',
  performedAt: '2026-09-23T05:00:00.000Z',
  trackingNumber: 'TR-101',
  minutesSincePreviousVisit: null,
  minutesSinceInspectorsPreviousVisit: null,
  executions: [
    { executionId: 'x1', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: 'خراش جزئی' },
  ],
  ...overrides,
});

/** Inspected twice in the range, two hours apart, by نیکروش; its one activity done both times. */
export const EXTRUDER: AppQcDashboardEquipment = {
  equipmentId: 'e1',
  equipmentName: 'اکسترودر 1',
  retired: false,
  visitCount: 2,
  activityCount: 3,
  lastVisitAt: '2026-09-23T07:00:00.000Z',
  lastInspectorName: 'نیکروش',
  minutesSinceLastVisit: 200,
  averageIntervalMinutes: 120,
  maxIntervalMinutes: 120,
  activities: [
    {
      activityId: 'q1',
      activityName: 'بازرسی ابعادی',
      count: 2,
      lastPerformedAt: '2026-09-23T07:00:00.000Z',
      averageIntervalMinutes: 120,
      maxIntervalMinutes: 120,
    },
  ],
};

/** Listed (an activity is assigned) but not inspected in the range. */
export const BRAIDER: AppQcDashboardEquipment = {
  equipmentId: 'e2',
  equipmentName: 'بریدر 1',
  retired: false,
  visitCount: 0,
  activityCount: 0,
  lastVisitAt: null,
  lastInspectorName: null,
  minutesSinceLastVisit: null,
  averageIntervalMinutes: null,
  maxIntervalMinutes: null,
  activities: [
    {
      activityId: 'q2',
      activityName: 'بازرسی ظاهری',
      count: 0,
      lastPerformedAt: null,
      averageIntervalMinutes: null,
      maxIntervalMinutes: null,
    },
  ],
};

export const LATER_VISIT = visit({
  visitId: 's2',
  performedAt: '2026-09-23T07:00:00.000Z',
  trackingNumber: 'TR-102',
  minutesSincePreviousVisit: 120,
  minutesSinceInspectorsPreviousVisit: 120,
  executions: [
    { executionId: 'x2', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: null },
    { executionId: 'x3', activityId: 'q3', activityName: 'کنترل چاپ', notes: 'چاپ کمرنگ' },
  ],
});

export const EARLIER_VISIT = visit();

/** A record the extruder's inspector marked «ایراد داشت»; every field overridable. */
export const issue = (overrides: Partial<AppQcDashboardIssue> = {}): AppQcDashboardIssue => ({
  executionId: 'x1',
  equipmentId: 'e1',
  equipmentName: 'اکسترودر 1',
  activityId: 'q1',
  activityName: 'بازرسی ابعادی',
  performedById: 'u1',
  performedByName: 'نیکروش',
  performedAt: '2026-09-23T05:00:00.000Z',
  trackingNumber: 'TR-101',
  notes: 'خراش جزئی',
  ...overrides,
});

/** The last whole day, 1405/07/01, as the page opens on it: two visits to the extruder, nothing at
 * the braider. */
export const DASHBOARD: AppQcDashboard = {
  from: '2026-09-22T20:30:00.000Z',
  to: '2026-09-23T20:29:59.999Z',
  preset: 'previous-day',
  shifts: [
    { date: '1405/07/01', name: 'صبح' },
    { date: '1405/07/01', name: 'شب' },
  ],
  separateShifts: false,
  endsNow: false,
  summary: { equipmentWithVisitsCount: 1, visitCount: 2, activityCount: 3, inspectorCount: 1 },
  equipment: [EXTRUDER, BRAIDER],
  inspectors: [
    {
      performedById: 'u1',
      performedByName: 'نیکروش',
      equipmentCount: 1,
      visitCount: 2,
      activityCount: 3,
      firstVisitAt: '2026-09-23T05:00:00.000Z',
      lastVisitAt: '2026-09-23T07:00:00.000Z',
    },
  ],
  visits: [LATER_VISIT, EARLIER_VISIT],
  issues: [
    issue({
      executionId: 'x3',
      activityId: 'q3',
      activityName: 'کنترل چاپ',
      performedAt: '2026-09-23T07:00:00.000Z',
      trackingNumber: 'TR-102',
      notes: 'چاپ کمرنگ',
    }),
    issue(),
  ],
};
