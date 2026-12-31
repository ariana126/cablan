import {
  QcDashboardEquipment,
  qcDashboardOf,
  QcDashboardRecord,
  QcDashboardScope,
} from './qc-dashboard';
import { QcSelection } from './value/qc-selection.vo';

// A time of day in Tehran (UTC+03:30) on Jalali 1405/06/31–07/05, which are
// 2026-09-22–27.
const GREGORIAN_DAY = {
  '06/31': '22',
  '07/01': '23',
  '07/02': '24',
  '07/03': '25',
  '07/05': '27',
} as const;
const at = (day: keyof typeof GREGORIAN_DAY, time: string) =>
  new Date(`2026-09-${GREGORIAN_DAY[day]}T${time}:00.000+03:30`);

const EXTRUDER = 'equipment-extruder';
const MIXER = 'equipment-mixer';
const DIMENSIONAL = { id: 'activity-dimensional', name: 'بازرسی ابعادی' };
const VISUAL = { id: 'activity-visual', name: 'بازرسی ظاهری' };
const NIKROOZ = { id: 'user-nikrooz', name: 'نیکروش' };
const KAVEH = { id: 'user-kaveh', name: 'کاوه' };

/** The day 1405/07/01, whole, every filter off. */
const ONE_DAY: QcDashboardScope = {
  selection: QcSelection.ofRange(at('07/01', '00:00'), at('07/01', '23:59')),
  equipmentId: null,
  activityId: null,
};

function equipment(
  id: string,
  overrides: Partial<QcDashboardEquipment> = {},
): QcDashboardEquipment {
  return {
    id,
    name: id === EXTRUDER ? 'اکسترودر 1' : 'میکسر 1',
    retired: false,
    assignedActivities: [DIMENSIONAL, VISUAL],
    ...overrides,
  };
}

let recordNumber = 0;

/**
 * One submission: a record per activity at `performedAt`, sharing a fresh
 * submission id unless `submissionId` says otherwise (`null`: one record made
 * on its own, as before issue #132).
 */
function visit(
  performedAt: Date,
  activities: readonly { id: string; name: string }[],
  options: {
    equipmentId?: string;
    performer?: { id: string; name: string };
    trackingNumber?: string;
    submissionId?: string | null;
    result?: QcDashboardRecord['result'];
    notes?: string | null;
  } = {},
): QcDashboardRecord[] {
  const submissionId =
    options.submissionId === undefined
      ? `submission-${++recordNumber}`
      : options.submissionId;
  const equipmentId = options.equipmentId ?? EXTRUDER;
  const performer = options.performer ?? NIKROOZ;
  return activities.map((activity) => ({
    id: `record-${++recordNumber}`,
    submissionId,
    equipmentId,
    equipmentName: equipmentId === EXTRUDER ? 'اکسترودر 1' : 'میکسر 1',
    activityId: activity.id,
    activityName: activity.name,
    performedById: performer.id,
    performedByName: performer.name,
    performedAt,
    trackingNumber: options.trackingNumber ?? 'TR-100',
    result: options.result ?? 'ok',
    notes: options.notes ?? null,
  }));
}

function extruderOf(
  figures: ReturnType<typeof qcDashboardOf>,
): ReturnType<typeof qcDashboardOf>['equipment'][number] {
  const found = figures.equipment.find(
    (candidate) => candidate.equipmentId === EXTRUDER,
  );
  if (!found) throw new Error('the extruder is not listed');
  return found;
}

const morningOf = (day: '07/02' | '07/03') => ({
  start: at(day, '06:00'),
  end: at(day, '18:00'),
});
const scopeOf = (...days: ('07/02' | '07/03')[]): QcDashboardScope => ({
  ...ONE_DAY,
  selection: QcSelection.ofWindows(
    days.map((day) => morningOf(day)),
    at('07/05', '08:00'),
  ),
});

const twoMornings = () => [
  ...visit(at('07/02', '08:00'), [DIMENSIONAL]),
  ...visit(at('07/02', '12:00'), [DIMENSIONAL]),
  ...visit(at('07/03', '08:00'), [DIMENSIONAL]),
  ...visit(at('07/03', '10:00'), [DIMENSIONAL]),
];

describe('qcDashboardOf', () => {
  describe('a submission is one visit', () => {
    it('counts the records sent together as one visit holding each activity', () => {
      const records = visit(at('07/01', '08:00'), [DIMENSIONAL, VISUAL]);

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits).toHaveLength(1);
      expect(
        sut.visits[0].executions.map((execution) => execution.activityId),
      ).toEqual([DIMENSIONAL.id, VISUAL.id]);
      expect(extruderOf(sut)).toMatchObject({
        visitCount: 1,
        activityCount: 2,
      });
    });

    it('counts a submission made five minutes later as a second visit', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '08:05'), [VISUAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits.map((each) => each.minutesSincePreviousVisit)).toEqual([
        5,
        null,
      ]);
      expect(extruderOf(sut).visitCount).toBe(2);
    });

    it('counts every record made on its own as a visit, even in the same minute', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL], { submissionId: null }),
        ...visit(at('07/01', '08:00'), [VISUAL], { submissionId: null }),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits.map((each) => each.visitId)).toEqual(
        records.map((record) => record.id).toReversed(),
      );
      expect(sut.summary.visitCount).toBe(2);
    });

    it('places a visit at its earliest record, an activity a resend added later included', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL], { submissionId: 'sent' }),
        ...visit(at('07/01', '08:04'), [VISUAL], { submissionId: 'sent' }),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(
        sut.visits.map((each) => [each.performedAt, each.executions.length]),
      ).toEqual([[at('07/01', '08:00'), 2]]);
    });

    it('keeps only the records of a visit inside the range, placed at the earliest of those', () => {
      // A resend stamped the added activity after midnight: the range's start splits it.
      const records = [
        ...visit(at('06/31', '23:58'), [DIMENSIONAL], { submissionId: 'sent' }),
        ...visit(at('07/01', '00:03'), [VISUAL], { submissionId: 'sent' }),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits).toHaveLength(1);
      expect(sut.visits[0]).toMatchObject({
        visitId: 'sent',
        performedAt: at('07/01', '00:03'),
        executions: [{ activityId: VISUAL.id }],
      });
      expect(extruderOf(sut)).toMatchObject({
        visitCount: 1,
        activityCount: 1,
      });
    });

    it('identifies a visit by its submission', () => {
      const records = visit(at('07/01', '08:00'), [DIMENSIONAL], {
        submissionId: 'submission-x',
      });

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits[0].visitId).toBe('submission-x');
    });

    it('carries what the visit says, each record with its own notes', () => {
      const records = visit(at('07/01', '08:00'), [DIMENSIONAL], {
        performer: KAVEH,
        trackingNumber: 'TR-7',
        notes: 'خراش جزئی',
      });

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.visits).toEqual([
        {
          visitId: records[0].submissionId,
          equipmentId: EXTRUDER,
          equipmentName: 'اکسترودر 1',
          performedById: KAVEH.id,
          performedByName: KAVEH.name,
          performedAt: at('07/01', '08:00'),
          trackingNumber: 'TR-7',
          minutesSincePreviousVisit: null,
          minutesSinceInspectorsPreviousVisit: null,
          executions: [
            {
              executionId: records[0].id,
              activityId: DIMENSIONAL.id,
              activityName: DIMENSIONAL.name,
              notes: 'خراش جزئی',
            },
          ],
        },
      ]);
    });
  });

  describe('summary', () => {
    it('counts the equipment visited, the visits, the records and the inspectors', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL, VISUAL]),
        ...visit(at('07/01', '09:00'), [DIMENSIONAL], { performer: KAVEH }),
        ...visit(at('07/01', '10:00'), [VISUAL], { equipmentId: MIXER }),
      ];

      const sut = qcDashboardOf(
        ONE_DAY,
        [equipment(EXTRUDER), equipment(MIXER), equipment('equipment-idle')],
        records,
      );

      expect(sut.summary).toEqual({
        equipmentWithVisitsCount: 2,
        visitCount: 3,
        activityCount: 4,
        inspectorCount: 2,
      });
    });
  });

  describe('equipment visit intervals', () => {
    it('measures the average and the longest interval between the visits inside the range', () => {
      const records = [
        ...visit(at('06/31', '20:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '10:00'), [VISUAL]),
        ...visit(at('07/01', '14:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 3,
        averageIntervalMinutes: 180,
        maxIntervalMinutes: 240,
      });
    });

    it('rounds the average to the whole minute', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '08:01'), [DIMENSIONAL]),
        ...visit(at('07/01', '08:03'), [DIMENSIONAL]),
        ...visit(at('07/01', '08:05'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      // 1, 2 and 2 minutes: 1.67 on average.
      expect(extruderOf(sut).averageIntervalMinutes).toBe(2);
    });

    it('averages the exact intervals, rounding only the average to the minute, while the longest stays whole minutes', () => {
      const records = [
        ...visit(new Date('2026-09-23T08:00:00.000+03:30'), [DIMENSIONAL]),
        ...visit(new Date('2026-09-23T08:00:40.000+03:30'), [DIMENSIONAL]),
        ...visit(new Date('2026-09-23T08:01:20.000+03:30'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      // 40 s and 40 s: 40 s on average, one minute rounded; each under a whole minute.
      expect(extruderOf(sut)).toMatchObject({
        averageIntervalMinutes: 1,
        maxIntervalMinutes: 0,
      });
    });

    it('has no interval with fewer than two visits', () => {
      const records = visit(at('07/01', '08:00'), [DIMENSIONAL, VISUAL]);

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut)).toMatchObject({
        averageIntervalMinutes: null,
        maxIntervalMinutes: null,
      });
    });

    it('measures only between the visits an inspector filter leaves', () => {
      // نیکروش at 08:00 and 12:00; کاوه's 09:00 is filtered out.
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '12:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 2,
        averageIntervalMinutes: 240,
        maxIntervalMinutes: 240,
      });
    });

    it('counts, with an activity filter, only the visits holding it, with that activity alone', () => {
      // {A,B} 08:00, {B} 10:00, {A} 12:00 filtered by A: B's records are gone.
      const byDimensional = { ...ONE_DAY, activityId: DIMENSIONAL.id };
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '12:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(byDimensional, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 2,
        activityCount: 2,
        averageIntervalMinutes: 240,
        maxIntervalMinutes: 240,
      });
      expect(
        extruderOf(sut).activities.map((activity) => activity.activityId),
      ).toEqual([DIMENSIONAL.id]);
    });
  });

  describe('last visit', () => {
    it('measures the time since the last visit to the end of the range and ignores a visit after it', () => {
      const untilEvening = {
        ...ONE_DAY,
        selection: QcSelection.ofRange(
          at('07/01', '00:00'),
          at('07/03', '20:00'),
        ),
      };
      const records = [
        ...visit(at('07/03', '08:00'), [DIMENSIONAL], { performer: KAVEH }),
        ...visit(at('07/05', '08:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(untilEvening, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 1,
        lastVisitAt: at('07/03', '08:00'),
        lastInspectorName: KAVEH.name,
        minutesSinceLastVisit: 720,
      });
    });
  });

  describe('per-activity intervals', () => {
    it('measures each activity over its own records on the equipment', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL, VISUAL]),
        ...visit(at('07/01', '09:00'), [VISUAL]),
        ...visit(at('07/01', '11:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '12:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(extruderOf(sut).activities).toEqual([
        {
          activityId: DIMENSIONAL.id,
          activityName: DIMENSIONAL.name,
          count: 3,
          lastPerformedAt: at('07/01', '12:00'),
          averageIntervalMinutes: 120,
          maxIntervalMinutes: 180,
        },
        {
          activityId: VISUAL.id,
          activityName: VISUAL.name,
          count: 2,
          lastPerformedAt: at('07/01', '09:00'),
          averageIntervalMinutes: 60,
          maxIntervalMinutes: 60,
        },
      ]);
    });

    it('lists an activity recorded but no longer assigned beside the assigned ones', () => {
      const retiredCheck = { id: 'activity-old', name: 'بازرسی قدیمی' };
      const records = visit(at('07/01', '08:00'), [retiredCheck]);

      const sut = qcDashboardOf(
        ONE_DAY,
        [equipment(EXTRUDER, { assignedActivities: [DIMENSIONAL] })],
        records,
      );

      expect(extruderOf(sut).activities).toEqual([
        {
          activityId: DIMENSIONAL.id,
          activityName: DIMENSIONAL.name,
          count: 0,
          lastPerformedAt: null,
          averageIntervalMinutes: null,
          maxIntervalMinutes: null,
        },
        {
          activityId: retiredCheck.id,
          activityName: retiredCheck.name,
          count: 1,
          lastPerformedAt: at('07/01', '08:00'),
          averageIntervalMinutes: null,
          maxIntervalMinutes: null,
        },
      ]);
    });
  });

  describe('which equipment is listed', () => {
    it('lists equipment in service with an activity assigned and no visit, without figures', () => {
      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], []);

      expect(sut.equipment).toEqual([
        {
          equipmentId: EXTRUDER,
          equipmentName: 'اکسترودر 1',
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
              activityId: DIMENSIONAL.id,
              activityName: DIMENSIONAL.name,
              count: 0,
              lastPerformedAt: null,
              averageIntervalMinutes: null,
              maxIntervalMinutes: null,
            },
            {
              activityId: VISUAL.id,
              activityName: VISUAL.name,
              count: 0,
              lastPerformedAt: null,
              averageIntervalMinutes: null,
              maxIntervalMinutes: null,
            },
          ],
        },
      ]);
      expect(sut.summary.equipmentWithVisitsCount).toBe(0);
    });

    it.each([
      ['retired', { retired: true }],
      ['without an activity assigned', { assignedActivities: [] }],
    ])(
      'leaves out equipment %s with no visit in the range',
      (_, overrides: Partial<QcDashboardEquipment>) => {
        const sut = qcDashboardOf(
          ONE_DAY,
          [equipment(EXTRUDER, overrides)],
          [],
        );

        expect(sut.equipment).toEqual([]);
      },
    );

    it.each([
      ['retired', { retired: true }],
      ['without an activity assigned', { assignedActivities: [] }],
    ])(
      'lists equipment %s that has a visit in the range',
      (_, overrides: Partial<QcDashboardEquipment>) => {
        const records = visit(at('07/01', '08:00'), [DIMENSIONAL]);

        const sut = qcDashboardOf(
          ONE_DAY,
          [equipment(EXTRUDER, overrides)],
          records,
        );

        expect(extruderOf(sut)).toMatchObject({
          retired: overrides.retired ?? false,
          visitCount: 1,
        });
      },
    );

    it('lists only the equipment filtered for', () => {
      const sut = qcDashboardOf(
        { ...ONE_DAY, equipmentId: MIXER },
        [equipment(EXTRUDER), equipment(MIXER)],
        [],
      );

      expect(sut.equipment.map((each) => each.equipmentId)).toEqual([MIXER]);
    });

    it('lists, with an activity filter, only the equipment that activity is assigned to', () => {
      const sut = qcDashboardOf(
        { ...ONE_DAY, activityId: VISUAL.id },
        [
          equipment(EXTRUDER, { assignedActivities: [DIMENSIONAL] }),
          equipment(MIXER),
        ],
        [],
      );

      expect(sut.equipment.map((each) => each.equipmentId)).toEqual([MIXER]);
      expect(
        sut.equipment[0].activities.map((each) => each.activityId),
      ).toEqual([VISUAL.id]);
    });
  });

  describe('inspectors', () => {
    it('counts what each inspector did, named as in their latest record', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL, VISUAL]),
        ...visit(at('07/01', '09:00'), [DIMENSIONAL], { performer: KAVEH }),
        ...visit(at('07/01', '10:00'), [VISUAL], { equipmentId: MIXER }),
        ...visit(at('07/01', '11:00'), [DIMENSIONAL], {
          performer: { id: NIKROOZ.id, name: 'نیکروش جدید' },
        }),
      ];

      const sut = qcDashboardOf(
        ONE_DAY,
        [equipment(EXTRUDER), equipment(MIXER)],
        records,
      );

      expect(sut.inspectors).toEqual(
        expect.arrayContaining([
          {
            performedById: NIKROOZ.id,
            performedByName: 'نیکروش جدید',
            equipmentCount: 2,
            visitCount: 3,
            activityCount: 4,
            firstVisitAt: at('07/01', '08:00'),
            lastVisitAt: at('07/01', '11:00'),
          },
          {
            performedById: KAVEH.id,
            performedByName: KAVEH.name,
            equipmentCount: 1,
            visitCount: 1,
            activityCount: 1,
            firstVisitAt: at('07/01', '09:00'),
            lastVisitAt: at('07/01', '09:00'),
          },
        ]),
      );
      expect(sut.inspectors).toHaveLength(2);
    });
  });

  describe('visits', () => {
    it('lists the visits newest first, each measured from the previous visit of its own equipment', () => {
      const records = [
        ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '09:00'), [DIMENSIONAL], { equipmentId: MIXER }),
        ...visit(at('07/01', '10:30'), [VISUAL]),
      ];

      const sut = qcDashboardOf(
        ONE_DAY,
        [equipment(EXTRUDER), equipment(MIXER)],
        records,
      );

      expect(
        sut.visits.map((each) => [
          each.equipmentId,
          each.performedAt,
          each.minutesSincePreviousVisit,
        ]),
      ).toEqual([
        [EXTRUDER, at('07/01', '10:30'), 150],
        [MIXER, at('07/01', '09:00'), null],
        [EXTRUDER, at('07/01', '08:00'), null],
      ]);
    });

    it('keeps a range’s bounds inclusive', () => {
      const records = [
        ...visit(at('07/01', '00:00'), [DIMENSIONAL]),
        ...visit(at('07/01', '23:59'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records);

      expect(sut.summary.visitCount).toBe(2);
    });
  });

  describe('separate stretches', () => {
    it('pools the gaps inside each stretch, never counting one across two', () => {
      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER)],
        twoMornings(),
      );

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 4,
        averageIntervalMinutes: 180,
        maxIntervalMinutes: 240,
      });
      expect(sut.visits.map((each) => each.minutesSincePreviousVisit)).toEqual([
        120,
        null,
        240,
        null,
      ]);
    });

    it('measures an inspector’s visits across equipment, anew in each stretch', () => {
      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER), equipment(MIXER)],
        [
          ...visit(at('07/02', '08:00'), [DIMENSIONAL]),
          ...visit(at('07/02', '09:30'), [DIMENSIONAL], { equipmentId: MIXER }),
          ...visit(at('07/03', '07:00'), [DIMENSIONAL]),
          ...visit(at('07/03', '07:45'), [DIMENSIONAL], { equipmentId: MIXER }),
        ],
      );

      expect(
        sut.visits.map((each) => each.minutesSinceInspectorsPreviousVisit),
      ).toEqual([45, null, 90, null]);
    });

    it('measures each of two interleaved inspectors on their own', () => {
      const sut = qcDashboardOf(
        ONE_DAY,
        [equipment(EXTRUDER)],
        [
          ...visit(at('07/01', '08:00'), [DIMENSIONAL]),
          ...visit(at('07/01', '08:10'), [DIMENSIONAL], { performer: KAVEH }),
          ...visit(at('07/01', '09:00'), [DIMENSIONAL]),
          ...visit(at('07/01', '10:10'), [DIMENSIONAL], { performer: KAVEH }),
        ],
      );

      expect(
        sut.visits.map((each) => each.minutesSinceInspectorsPreviousVisit),
      ).toEqual([120, 60, null, null]);
    });

    it('measures across shifts that touch, which make one stretch', () => {
      const sut = qcDashboardOf(
        {
          ...ONE_DAY,
          selection: QcSelection.ofWindows(
            [
              { start: at('07/01', '06:00'), end: at('07/01', '18:00') },
              { start: at('07/01', '18:00'), end: at('07/02', '06:00') },
            ],
            at('07/03', '12:00'),
          ),
        },
        [equipment(EXTRUDER)],
        [
          ...visit(at('07/01', '17:00'), [DIMENSIONAL]),
          ...visit(at('07/01', '19:00'), [DIMENSIONAL]),
        ],
      );

      expect(sut.visits[0].minutesSincePreviousVisit).toBe(120);
      expect(extruderOf(sut)).toMatchObject({
        averageIntervalMinutes: 120,
        maxIntervalMinutes: 120,
      });
    });

    it('measures each activity’s intervals inside each stretch too', () => {
      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER)],
        twoMornings(),
      );

      expect(extruderOf(sut).activities[0]).toMatchObject({
        activityId: DIMENSIONAL.id,
        count: 4,
        lastPerformedAt: at('07/03', '10:00'),
        averageIntervalMinutes: 180,
        maxIntervalMinutes: 240,
      });
    });

    it('has no interval when no stretch holds two visits', () => {
      const records = [
        ...visit(at('07/02', '08:00'), [DIMENSIONAL]),
        ...visit(at('07/03', '08:00'), [DIMENSIONAL]),
      ];

      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER)],
        records,
      );

      expect(extruderOf(sut)).toMatchObject({
        visitCount: 2,
        averageIntervalMinutes: null,
        maxIntervalMinutes: null,
      });
    });

    it('measures the time since the last visit to the end of the selection', () => {
      const sut = qcDashboardOf(
        scopeOf('07/02'),
        [equipment(EXTRUDER)],
        visit(at('07/02', '10:00'), [DIMENSIONAL]),
      );

      expect(extruderOf(sut).minutesSinceLastVisit).toBe(480);
    });

    it('does not count a record outside every stretch', () => {
      const records = [
        ...visit(at('07/02', '10:00'), [DIMENSIONAL]),
        ...visit(at('07/02', '20:00'), [DIMENSIONAL], { performer: KAVEH }),
      ];

      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER)],
        records,
      );

      expect(sut.summary).toMatchObject({
        visitCount: 1,
        activityCount: 1,
        inspectorCount: 1,
      });
    });

    it('keeps a submission lying in two stretches one visit, at its earliest record', () => {
      const records = [
        ...visit(at('07/02', '17:59'), [DIMENSIONAL], { submissionId: 'sent' }),
        ...visit(at('07/03', '06:01'), [VISUAL], { submissionId: 'sent' }),
      ];

      const sut = qcDashboardOf(
        scopeOf('07/02', '07/03'),
        [equipment(EXTRUDER)],
        records,
      );

      expect(
        sut.visits.map((each) => [each.performedAt, each.executions.length]),
      ).toEqual([[at('07/02', '17:59'), 2]]);
    });
  });

  describe('the reported issues', () => {
    it('refuses an issue without notes, naming the record, rather than list it empty', () => {
      const records = visit(at('07/01', '08:00'), [DIMENSIONAL], {
        result: 'issue',
      });

      expect(() =>
        qcDashboardOf(ONE_DAY, [equipment(EXTRUDER)], records),
      ).toThrow(records[0].id);
    });
  });
});
