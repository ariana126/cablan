import { Identity } from '@framework/domain';
import {
  MaintenanceWorld,
  NIKROOZ,
} from '@maintenance/application/support/maintenance-world';
import { StubShiftCalendarReader } from '@maintenance/application/support/stub-shift-calendar-reader';
import { InvalidQcDashboardRange } from '@maintenance/domain/exceptions/invalid-qc-dashboard-range.exception';
import { EquipmentName } from '@maintenance/domain/value/equipment-name.vo';

import { GetQcDashboardHandler } from './get-qc-dashboard.handler';
import {
  GetQcDashboardQuery,
  QcDashboardCriteria,
} from './get-qc-dashboard.query';
import { QcDashboardReadModel } from './qc-dashboard.read-model';

// A time of day in Tehran (UTC+03:30) on Jalali 1405/07/01–03, which are
// 2026-09-23–25.
const GREGORIAN_DAY = { '01': '23', '02': '24', '03': '25' } as const;
const at = (day: keyof typeof GREGORIAN_DAY, time: string) =>
  new Date(`2026-09-${GREGORIAN_DAY[day]}T${time}:00.000+03:30`);

const KAVEH = { id: Identity.new(), name: 'کاوه' };

const none: QcDashboardCriteria = {
  preset: null,
  shifts: null,
  from: null,
  to: null,
  equipmentId: null,
  activityId: null,
  performedById: null,
  trackingNumber: null,
};

const day1 = { ...none, from: at('01', '00:00'), to: at('01', '23:59') };

function makeSut() {
  const world = new MaintenanceWorld('2026-09-25');
  world.clock.set(at('03', '20:00'));
  const calendar = new StubShiftCalendarReader();
  const sut = new GetQcDashboardHandler(
    world.clock,
    world.qcExecutionReader,
    world.qcAssignmentReader,
    calendar,
  );
  const extruder = world.equipment('اکسترودر 1');
  const mixer = world.equipment('میکسر 1');
  const dimensional = world.qcActivity('بازرسی ابعادی');
  const visual = world.qcActivity('بازرسی ظاهری');
  world.qcAssigned(extruder, dimensional, visual);
  world.qcAssigned(mixer, dimensional);
  return { world, calendar, sut, extruder, mixer, dimensional, visual };
}

async function issuesAsked(
  sut: GetQcDashboardHandler,
  criteria: Partial<QcDashboardCriteria> = {},
) {
  const dashboard = await sut.execute(
    new GetQcDashboardQuery({ ...day1, ...criteria }),
  );
  return dashboard.issues;
}

/** What an answer says it covers. */
const covered = (dashboard: QcDashboardReadModel) => ({
  from: dashboard.from,
  to: dashboard.to,
  preset: dashboard.preset,
  shifts: dashboard.shifts,
  separateShifts: dashboard.separateShifts,
  endsNow: dashboard.endsNow,
});

describe('GetQcDashboardHandler', () => {
  describe('what it covers', () => {
    const MORNING = { date: '1405/07/02', name: 'صبح' };
    const NIGHT = { date: '1405/07/02', name: 'شب' };
    const morning = { start: at('02', '06:00'), end: at('02', '14:00') };
    const night = { start: at('02', '22:00'), end: at('03', '06:00') };

    it('is the previous day’s shifts when nothing is asked', async () => {
      const { sut, calendar } = makeSut();
      calendar.presets = { 'previous-day': [MORNING] };
      calendar.windows = [morning];

      const dashboard = await sut.execute(new GetQcDashboardQuery(none));

      expect(calendar.presetsAskedFor).toEqual(['previous-day']);
      expect(calendar.windowsAskedFor).toEqual([[MORNING]]);
      expect(covered(dashboard)).toEqual({
        from: morning.start.toISOString(),
        to: morning.end.toISOString(),
        preset: 'previous-day',
        shifts: [MORNING],
        separateShifts: false,
        endsNow: false,
      });
    });

    it('is the last 24 hours when nothing is asked and no program covers now', async () => {
      const { sut } = makeSut();

      const dashboard = await sut.execute(new GetQcDashboardQuery(none));

      expect(covered(dashboard)).toEqual({
        from: at('02', '20:00').toISOString(),
        to: at('03', '20:00').toISOString(),
        preset: null,
        shifts: null,
        separateShifts: false,
        endsNow: true,
      });
    });

    it('holds nothing, not the last 24 hours, when a preset asked for has no shifts', async () => {
      const { world, sut, extruder, dimensional } = makeSut();
      world.qcRecorded(extruder, dimensional, at('03', '19:00'));

      const dashboard = await sut.execute(
        new GetQcDashboardQuery({ ...none, preset: 'previous-day' }),
      );

      expect(dashboard.visits).toEqual([]);
      expect(covered(dashboard)).toMatchObject({
        preset: 'previous-day',
        shifts: [],
      });
    });

    it('ends now for a shift still running', async () => {
      const { sut, calendar } = makeSut();
      calendar.presets = { current: [NIGHT] };
      calendar.windows = [{ start: at('03', '14:00'), end: at('03', '22:00') }];

      const dashboard = await sut.execute(
        new GetQcDashboardQuery({ ...none, preset: 'current' }),
      );

      expect(covered(dashboard)).toMatchObject({
        to: at('03', '20:00').toISOString(),
        preset: 'current',
        shifts: [NIGHT],
        endsNow: true,
      });
    });

    it('reads the records of the shifts asked for, with one look at the calendar', async () => {
      const { world, sut, calendar, extruder, dimensional } = makeSut();
      calendar.windows = [morning, night];
      world.qcRecorded(extruder, dimensional, at('02', '08:00'));
      world.qcRecorded(extruder, dimensional, at('02', '18:00'));
      world.qcRecorded(extruder, dimensional, at('02', '23:00'));

      const dashboard = await sut.execute(
        new GetQcDashboardQuery({ ...none, shifts: [MORNING, NIGHT] }),
      );

      expect(calendar.windowsAskedFor).toEqual([[MORNING, NIGHT]]);
      expect(calendar.presetsAskedFor).toEqual([]);
      expect(dashboard.visits.map((each) => each.performedAt)).toEqual([
        at('02', '23:00').toISOString(),
        at('02', '08:00').toISOString(),
      ]);
      expect(covered(dashboard)).toMatchObject({
        preset: null,
        shifts: [MORNING, NIGHT],
        separateShifts: true,
      });
    });

    // The figures clip to the selection by themselves, so only this keeps the
    // whole history from being loaded.
    it('asks the reader for the records of the selection alone', async () => {
      const { world, sut, calendar } = makeSut();
      calendar.windows = [morning, night];
      const read = jest.spyOn(world.qcExecutionReader, 'visitRecords');

      await sut.execute(
        new GetQcDashboardQuery({ ...none, shifts: [MORNING, NIGHT] }),
      );

      expect(read).toHaveBeenCalledWith(
        expect.objectContaining({
          from: null,
          to: null,
          windows: [morning, night],
        }),
      );
    });

    it('matches nothing for an empty list of shifts', async () => {
      const { world, sut, calendar, extruder, dimensional } = makeSut();
      world.qcRecorded(extruder, dimensional, at('03', '19:00'));

      const dashboard = await sut.execute(
        new GetQcDashboardQuery({ ...none, shifts: [] }),
      );

      expect(calendar.presetsAskedFor).toEqual([]);
      expect(dashboard.visits).toEqual([]);
      expect(dashboard.shifts).toEqual([]);
    });

    it('is the range asked for', async () => {
      const { sut, calendar } = makeSut();

      const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

      expect(covered(dashboard)).toEqual({
        from: at('01', '00:00').toISOString(),
        to: at('01', '23:59').toISOString(),
        preset: null,
        shifts: null,
        separateShifts: false,
        endsNow: false,
      });
      expect(calendar.presetsAskedFor).toEqual([]);
    });

    it.each<[string, string, Partial<QcDashboardCriteria>]>([
      ['a preset with shifts', 'preset', { preset: 'current', shifts: [] }],
      [
        'a preset with a range start',
        'preset',
        { preset: 'current', from: at('01', '00:00') },
      ],
      [
        'a preset with a range end',
        'preset',
        { preset: 'current', to: at('01', '00:00') },
      ],
      [
        'shifts with a range start',
        'shifts',
        { shifts: [], from: at('01', '00:00') },
      ],
      [
        'shifts with a range end',
        'shifts',
        { shifts: [], to: at('01', '00:00') },
      ],
      ['a range without its end', 'to', { from: at('01', '00:00') }],
      ['a range without its start', 'from', { to: at('01', '23:59') }],
      [
        'a range starting after it ends',
        'from',
        { from: at('02', '00:00'), to: at('01', '00:00') },
      ],
    ])('refuses %s, on `%s`', async (_, field, asked) => {
      const { sut } = makeSut();

      const reading = sut.execute(
        new GetQcDashboardQuery({ ...none, ...asked }),
      );

      await expect(reading).rejects.toBeInstanceOf(InvalidQcDashboardRange);
      await expect(reading).rejects.toMatchObject({ field });
    });
  });

  it('groups a submission into one visit and reads it back with its records, newest first', async () => {
    const { world, sut, extruder, dimensional, visual } = makeSut();
    const submissionId = Identity.new();
    const first = world.qcRecorded(extruder, dimensional, at('01', '08:00'), {
      submissionId,
      notes: 'خراش جزئی',
    });
    const second = world.qcRecorded(extruder, visual, at('01', '08:00'), {
      submissionId,
    });
    const alone = world.qcRecorded(extruder, visual, at('01', '10:00'));

    const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

    expect(dashboard.visits).toEqual([
      {
        visitId: alone.id.asString(),
        equipmentId: extruder.id.asString(),
        equipmentName: 'اکسترودر 1',
        performedById: NIKROOZ.id.asString(),
        performedByName: 'نیکروش',
        performedAt: at('01', '10:00').toISOString(),
        trackingNumber: 'TR-100',
        minutesSincePreviousVisit: 120,
        minutesSinceInspectorsPreviousVisit: 120,
        executions: [
          {
            executionId: alone.id.asString(),
            activityId: visual.id.asString(),
            activityName: 'بازرسی ظاهری',
            notes: null,
          },
        ],
      },
      {
        visitId: submissionId.asString(),
        equipmentId: extruder.id.asString(),
        equipmentName: 'اکسترودر 1',
        performedById: NIKROOZ.id.asString(),
        performedByName: 'نیکروش',
        performedAt: at('01', '08:00').toISOString(),
        trackingNumber: 'TR-100',
        minutesSincePreviousVisit: null,
        minutesSinceInspectorsPreviousVisit: null,
        executions: [
          {
            executionId: first.id.asString(),
            activityId: dimensional.id.asString(),
            activityName: 'بازرسی ابعادی',
            notes: 'خراش جزئی',
          },
          {
            executionId: second.id.asString(),
            activityId: visual.id.asString(),
            activityName: 'بازرسی ظاهری',
            notes: null,
          },
        ],
      },
    ]);
    expect(dashboard.summary).toEqual({
      equipmentWithVisitsCount: 1,
      visitCount: 2,
      activityCount: 3,
      inspectorCount: 1,
    });
  });

  it('filters first: an inspector filter measures the intervals between that inspector’s visits only', async () => {
    const { world, sut, extruder, dimensional } = makeSut();
    world.qcRecorded(extruder, dimensional, at('01', '08:00'));
    world.qcRecorded(extruder, dimensional, at('01', '09:00'), {
      performer: KAVEH,
    });
    world.qcRecorded(extruder, dimensional, at('01', '12:00'));

    const dashboard = await sut.execute(
      new GetQcDashboardQuery({ ...day1, performedById: NIKROOZ.id }),
    );

    expect(dashboard.equipment[0]).toMatchObject({
      equipmentName: 'اکسترودر 1',
      visitCount: 2,
      averageIntervalMinutes: 240,
      maxIntervalMinutes: 240,
    });
    expect(dashboard.inspectors.map((each) => each.performedByName)).toEqual([
      'نیکروش',
    ]);
  });

  it('filters first: an activity filter keeps a visit holding it, with that activity alone', async () => {
    const { world, sut, extruder, dimensional, visual } = makeSut();
    const both = Identity.new();
    world.qcRecorded(extruder, dimensional, at('01', '08:00'), {
      submissionId: both,
    });
    world.qcRecorded(extruder, visual, at('01', '08:00'), {
      submissionId: both,
    });
    world.qcRecorded(extruder, visual, at('01', '10:00'));
    world.qcRecorded(extruder, dimensional, at('01', '12:00'));

    const dashboard = await sut.execute(
      new GetQcDashboardQuery({ ...day1, activityId: dimensional.id }),
    );

    expect(dashboard.equipment).toHaveLength(2);
    expect(dashboard.equipment[0]).toMatchObject({
      equipmentName: 'اکسترودر 1',
      visitCount: 2,
      activityCount: 2,
      averageIntervalMinutes: 240,
      maxIntervalMinutes: 240,
      activities: [{ activityName: 'بازرسی ابعادی', count: 2 }],
    });
  });

  it('carries every figure of a listed piece of equipment, its instants as ISO', async () => {
    const { world, sut, extruder, dimensional, visual } = makeSut();
    world.qcRecorded(extruder, dimensional, at('03', '08:00'), {
      performer: KAVEH,
    });

    const dashboard = await sut.execute(
      new GetQcDashboardQuery({
        ...none,
        from: at('03', '00:00'),
        to: at('03', '20:00'),
        equipmentId: extruder.id,
      }),
    );

    expect(dashboard.equipment).toEqual([
      {
        equipmentId: extruder.id.asString(),
        equipmentName: 'اکسترودر 1',
        retired: false,
        visitCount: 1,
        activityCount: 1,
        lastVisitAt: at('03', '08:00').toISOString(),
        lastInspectorName: 'کاوه',
        minutesSinceLastVisit: 720,
        averageIntervalMinutes: null,
        maxIntervalMinutes: null,
        activities: [
          {
            activityId: dimensional.id.asString(),
            activityName: 'بازرسی ابعادی',
            count: 1,
            lastPerformedAt: at('03', '08:00').toISOString(),
            averageIntervalMinutes: null,
            maxIntervalMinutes: null,
          },
          {
            activityId: visual.id.asString(),
            activityName: 'بازرسی ظاهری',
            count: 0,
            lastPerformedAt: null,
            averageIntervalMinutes: null,
            maxIntervalMinutes: null,
          },
        ],
      },
    ]);
  });

  it('orders the equipment by last visit, newest first, then those without a visit by name', async () => {
    const { world, sut, extruder, mixer, dimensional } = makeSut();
    const press = world.equipment('پرس 1');
    const bender = world.equipment('بستر 1');
    world.qcAssigned(press, dimensional);
    world.qcAssigned(bender, dimensional);
    world.qcRecorded(extruder, dimensional, at('01', '08:00'));
    world.qcRecorded(mixer, dimensional, at('01', '09:00'));

    const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

    expect(dashboard.equipment.map((each) => each.equipmentName)).toEqual([
      'میکسر 1',
      'اکسترودر 1',
      'بستر 1',
      'پرس 1',
    ]);
  });

  it('leaves out retired equipment without a visit and lists it with one', async () => {
    const { world, sut, extruder, mixer, dimensional } = makeSut();
    world.qcRecorded(extruder, dimensional, at('01', '08:00'));
    extruder.retire(at('01', '09:00'));
    mixer.retire(at('01', '09:00'));

    const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

    expect(
      dashboard.equipment.map((each) => [each.equipmentName, each.retired]),
    ).toEqual([['اکسترودر 1', true]]);
  });

  it('orders the inspectors by last visit, newest first', async () => {
    const { world, sut, extruder, mixer, dimensional } = makeSut();
    world.qcRecorded(extruder, dimensional, at('01', '08:00'));
    world.qcRecorded(mixer, dimensional, at('01', '09:00'), {
      performer: KAVEH,
    });
    world.qcRecorded(mixer, dimensional, at('01', '07:00'));

    const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

    expect(dashboard.inspectors).toEqual([
      {
        performedById: KAVEH.id.asString(),
        performedByName: 'کاوه',
        equipmentCount: 1,
        visitCount: 1,
        activityCount: 1,
        firstVisitAt: at('01', '09:00').toISOString(),
        lastVisitAt: at('01', '09:00').toISOString(),
      },
      {
        performedById: NIKROOZ.id.asString(),
        performedByName: 'نیکروش',
        equipmentCount: 2,
        visitCount: 2,
        activityCount: 2,
        firstVisitAt: at('01', '07:00').toISOString(),
        lastVisitAt: at('01', '08:00').toISOString(),
      },
    ]);
  });

  it('shows the equipment’s current name', async () => {
    const { world, sut, extruder, dimensional } = makeSut();
    world.qcRecorded(extruder, dimensional, at('01', '08:00'));
    extruder.correctName(EquipmentName.fromString('اکسترودر خط یک'));

    const dashboard = await sut.execute(
      new GetQcDashboardQuery({ ...day1, equipmentId: extruder.id }),
    );

    expect(dashboard.equipment[0].equipmentName).toBe('اکسترودر خط یک');
    expect(dashboard.visits[0].equipmentName).toBe('اکسترودر خط یک');
  });

  describe('the reported issues', () => {
    const issue = { result: 'issue', notes: 'خراش' } as const;

    it('lists the records in the range that found an issue, newest first', async () => {
      const { world, sut, extruder, mixer, dimensional } = makeSut();
      world.qcRecorded(extruder, dimensional, at('01', '09:00'));
      world.qcRecorded(mixer, dimensional, at('01', '08:00'), issue);
      world.qcRecorded(extruder, dimensional, at('01', '10:00'), issue);
      world.qcRecorded(extruder, dimensional, at('02', '20:00'), issue);

      const issues = await issuesAsked(sut);

      expect(
        issues.map((each) => [each.equipmentName, each.performedAt]),
      ).toEqual([
        ['اکسترودر 1', at('01', '10:00').toISOString()],
        ['میکسر 1', at('01', '08:00').toISOString()],
      ]);
    });

    it('carries each issue with its record and the current names', async () => {
      const { world, sut, extruder, dimensional } = makeSut();
      const record = world.qcRecorded(
        extruder,
        dimensional,
        at('01', '08:00'),
        {
          result: 'issue',
          notes: 'خراش\nروی روکش',
          trackingNumber: 'TR-201',
          performer: KAVEH,
        },
      );
      extruder.correctName(EquipmentName.fromString('اکسترودر خط یک'));

      const issues = await issuesAsked(sut);

      expect(issues).toStrictEqual([
        {
          executionId: record.id.asString(),
          equipmentId: extruder.id.asString(),
          equipmentName: 'اکسترودر خط یک',
          activityId: dimensional.id.asString(),
          activityName: 'بازرسی ابعادی',
          performedById: KAVEH.id.asString(),
          performedByName: 'کاوه',
          performedAt: at('01', '08:00').toISOString(),
          trackingNumber: 'TR-201',
          notes: 'خراش\nروی روکش',
        },
      ]);
    });

    it('keeps only the filtered equipment’s', async () => {
      const { world, sut, extruder, mixer, dimensional } = makeSut();
      world.qcRecorded(mixer, dimensional, at('01', '08:00'), issue);
      const kept = world.qcRecorded(
        extruder,
        dimensional,
        at('01', '09:00'),
        issue,
      );

      const issues = await issuesAsked(sut, { equipmentId: extruder.id });

      expect(issues.map((each) => each.executionId)).toEqual([
        kept.id.asString(),
      ]);
    });

    it('applies the activity filter to the record’s own activity, not to its visit', async () => {
      const { world, sut, extruder, dimensional, visual } = makeSut();
      const submissionId = Identity.new();
      const found = world.qcRecorded(extruder, visual, at('01', '08:00'), {
        ...issue,
        submissionId,
      });
      world.qcRecorded(extruder, dimensional, at('01', '08:00'), {
        submissionId,
      });

      const ofTheOkActivity = await issuesAsked(sut, {
        activityId: dimensional.id,
      });
      const ofTheIssueActivity = await issuesAsked(sut, {
        activityId: visual.id,
      });

      expect(ofTheOkActivity).toEqual([]);
      expect(ofTheIssueActivity.map((each) => each.executionId)).toEqual([
        found.id.asString(),
      ]);
    });

    it('puts the one made later first among issues of one instant', async () => {
      const { world, sut, extruder, dimensional, visual } = makeSut();
      const submissionId = Identity.new();
      const first = world.qcRecorded(extruder, dimensional, at('01', '08:00'), {
        ...issue,
        submissionId,
      });
      const second = world.qcRecorded(extruder, visual, at('01', '08:00'), {
        ...issue,
        submissionId,
      });

      const issues = await issuesAsked(sut);

      expect(issues.map((each) => each.executionId)).toEqual([
        second.id.asString(),
        first.id.asString(),
      ]);
    });

    it('matches the tracking number as the visits do', async () => {
      const { world, sut, extruder, dimensional } = makeSut();
      world.qcRecorded(extruder, dimensional, at('01', '08:00'), issue);
      const kept = world.qcRecorded(extruder, dimensional, at('01', '09:00'), {
        ...issue,
        trackingNumber: 'AB-205',
      });

      const issues = await issuesAsked(sut, { trackingNumber: 'b-20' });

      expect(issues.map((each) => each.executionId)).toEqual([
        kept.id.asString(),
      ]);
    });

    it('leaves the counts and intervals as they are: a visit with an issue counts once', async () => {
      const { world, sut, extruder, dimensional, visual } = makeSut();
      const submissionId = Identity.new();
      world.qcRecorded(extruder, dimensional, at('01', '08:00'), {
        ...issue,
        submissionId,
      });
      world.qcRecorded(extruder, visual, at('01', '08:00'), {
        ...issue,
        submissionId,
      });
      world.qcRecorded(extruder, dimensional, at('01', '10:00'));

      const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

      expect(dashboard.summary).toEqual({
        equipmentWithVisitsCount: 1,
        visitCount: 2,
        activityCount: 3,
        inspectorCount: 1,
      });
      expect(dashboard.equipment[0]).toMatchObject({
        visitCount: 2,
        averageIntervalMinutes: 120,
        maxIntervalMinutes: 120,
      });
    });
  });
});
