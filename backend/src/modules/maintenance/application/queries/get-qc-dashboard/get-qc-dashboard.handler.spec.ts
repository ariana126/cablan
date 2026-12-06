import { Identity } from '@framework/domain';
import {
  MaintenanceWorld,
  NIKROOZ,
} from '@maintenance/application/support/maintenance-world';
import { InvalidQcDashboardRange } from '@maintenance/domain/exceptions/invalid-qc-dashboard-range.exception';
import { EquipmentName } from '@maintenance/domain/value/equipment-name.vo';

import { GetQcDashboardHandler } from './get-qc-dashboard.handler';
import {
  GetQcDashboardQuery,
  QcDashboardCriteria,
} from './get-qc-dashboard.query';

// A time of day in Tehran (UTC+03:30) on Jalali 1405/07/01–03, which are
// 2026-09-23–25.
const GREGORIAN_DAY = { '01': '23', '02': '24', '03': '25' } as const;
const at = (day: keyof typeof GREGORIAN_DAY, time: string) =>
  new Date(`2026-09-${GREGORIAN_DAY[day]}T${time}:00.000+03:30`);

const KAVEH = { id: Identity.new(), name: 'کاوه' };

const none: QcDashboardCriteria = {
  period: null,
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
  const sut = new GetQcDashboardHandler(
    world.clock,
    world.qcExecutionReader,
    world.qcAssignmentReader,
  );
  const extruder = world.equipment('اکسترودر 1');
  const mixer = world.equipment('میکسر 1');
  const dimensional = world.qcActivity('بازرسی ابعادی');
  const visual = world.qcActivity('بازرسی ظاهری');
  world.qcAssigned(extruder, dimensional, visual);
  world.qcAssigned(mixer, dimensional);
  return { world, sut, extruder, mixer, dimensional, visual };
}

describe('GetQcDashboardHandler', () => {
  describe('the range', () => {
    it('covers the last 24 hours up to now when no range is asked for', async () => {
      const { sut } = makeSut();

      const dashboard = await sut.execute(new GetQcDashboardQuery(none));

      expect([dashboard.from, dashboard.to]).toEqual([
        at('02', '20:00').toISOString(),
        at('03', '20:00').toISOString(),
      ]);
    });

    it.each([
      ['24h', at('02', '20:00')],
      ['7d', new Date('2026-09-18T16:30:00.000Z')],
      ['30d', new Date('2026-08-26T16:30:00.000Z')],
    ] as const)('covers the last %s up to now', async (period, from) => {
      const { sut } = makeSut();

      const dashboard = await sut.execute(
        new GetQcDashboardQuery({ ...none, period }),
      );

      expect([dashboard.from, dashboard.to]).toEqual([
        from.toISOString(),
        at('03', '20:00').toISOString(),
      ]);
    });

    it('covers the range asked for', async () => {
      const { sut } = makeSut();

      const dashboard = await sut.execute(new GetQcDashboardQuery(day1));

      expect([dashboard.from, dashboard.to]).toEqual([
        at('01', '00:00').toISOString(),
        at('01', '23:59').toISOString(),
      ]);
    });

    it.each([
      ['from', { from: at('01', '00:00') }],
      ['to', { to: at('01', '23:59') }],
    ])(
      'refuses a period given together with %s, naming the period',
      async (_, bound) => {
        const { sut } = makeSut();

        await expect(
          sut.execute(
            new GetQcDashboardQuery({ ...none, period: '24h', ...bound }),
          ),
        ).rejects.toMatchObject({ field: 'period' });
      },
    );

    it.each([
      ['to', { from: at('01', '00:00') }],
      ['from', { to: at('01', '23:59') }],
    ])('refuses a range without %s, naming it', async (missing, bound) => {
      const { sut } = makeSut();

      const reading = sut.execute(
        new GetQcDashboardQuery({ ...none, ...bound }),
      );

      await expect(reading).rejects.toBeInstanceOf(InvalidQcDashboardRange);
      await expect(reading).rejects.toMatchObject({ field: missing });
    });

    it('refuses a range starting after it ends, on its start', async () => {
      const { sut } = makeSut();

      await expect(
        sut.execute(
          new GetQcDashboardQuery({
            ...none,
            from: at('02', '00:00'),
            to: at('01', '00:00'),
          }),
        ),
      ).rejects.toMatchObject({ field: 'from' });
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
});
