import { ShiftRef, TimeWindow } from '@framework/application';
import { EntityNotFound, Identity } from '@framework/domain';
import { InvalidPmHistoryRange } from '@maintenance/application/exceptions/invalid-pm-history-range.exception';
import { PmPlanReader } from '@maintenance/application/service/pm-plan-reader';
import { tehranMorningOf } from '@maintenance/application/support/fixed-clock';
import { MaintenanceWorld } from '@maintenance/application/support/maintenance-world';
import { StubShiftCalendarReader } from '@maintenance/application/support/stub-shift-calendar-reader';
import { ActivitySpecialty } from '@maintenance/domain/value/activity-specialty.vo';
import { CalendarDate } from '@maintenance/domain/value/calendar-date.vo';
import { IntervalDays } from '@maintenance/domain/value/interval-days.vo';
import { MaintenanceActivityName } from '@maintenance/domain/value/maintenance-activity-name.vo';
import { OperatingHours } from '@maintenance/domain/value/operating-hours.vo';

import { GetEquipmentMaintenanceHistoryHandler } from './get-equipment-maintenance-history.handler';
import { GetEquipmentMaintenanceHistoryQuery } from './get-equipment-maintenance-history.query';
import { MaintenanceHistoryEntryReadModel } from './maintenance-history-entry.read-model';

/** A shift as the calendar gives it, and the window it is. */
function shift(date: string, name: string, start: string, end: string) {
  return {
    ref: { date, name },
    window: { start: new Date(start), end: new Date(end) },
  };
}

// Tehran is UTC+03:30; 1405/07/06 is 2026-09-28.
const MORNING_0706 = shift(
  '1405/07/06',
  'صبح',
  '2026-09-28T06:00:00+03:30',
  '2026-09-28T18:00:00+03:30',
);
const NIGHT_0706 = shift(
  '1405/07/06',
  'شب',
  '2026-09-28T18:00:00+03:30',
  '2026-09-29T06:00:00+03:30',
);
const NIGHT_0708 = shift(
  '1405/07/08',
  'شب',
  '2026-09-30T18:00:00+03:30',
  '2026-10-01T06:00:00+03:30',
);

/** Knows only the three shifts above, as `windowsOf` knows only its own. */
class CalendarOfThreeShifts extends StubShiftCalendarReader {
  override async windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    await super.windowsOf(shifts);
    return [MORNING_0706, NIGHT_0706, NIGHT_0708]
      .filter(({ ref }) =>
        shifts.some(({ date, name }) => date === ref.date && name === ref.name),
      )
      .map(({ window }) => window);
  }
}

function makeSut(today: string) {
  const world = new MaintenanceWorld(today);
  const calendar = new CalendarOfThreeShifts();
  const sut = new GetEquipmentMaintenanceHistoryHandler(
    world.equipmentRepository,
    world.executionRepository,
    new PmPlanReader(
      world.activityRepository,
      world.executionRepository,
      world.clock,
    ),
    calendar,
  );
  return { world, sut, calendar };
}

/** «اکسترودر 1»'s oil change, every 7 days from 07/01. */
function withWeeklyOilChange(today: string) {
  const { world, sut } = makeSut(today);
  const extruder = world.equipment('اکسترودر 1');
  const oilChange = world.activity('تعویض روغن');
  const item = world.planItem(extruder, oilChange, 7, '2026-07-01');
  return { world, sut, extruder, oilChange, item };
}

/** From the first Tehran instant of the first day to the last of the second. */
function daysRange([first, last]: [string, string]): { from: Date; to: Date } {
  const { until } = CalendarDate.fromString(last).instantsInTehran();
  return {
    from: CalendarDate.fromString(first).instantsInTehran().from,
    to: new Date(until.getTime() - 1),
  };
}

function historyOf(
  sut: GetEquipmentMaintenanceHistoryHandler,
  equipmentId: Identity,
  range: [string, string] | null = null,
): Promise<MaintenanceHistoryEntryReadModel[]> {
  return sut.execute(
    new GetEquipmentMaintenanceHistoryQuery(
      equipmentId,
      null,
      range ? daysRange(range) : null,
    ),
  );
}

/** The history within `range`: the 07/01 oil change done late on 07/06, nothing since, today 07/16. */
function lateFirstThenNothing(range: [string, string]) {
  const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-16');
  world.executed(extruder, item, '2026-07-01', tehranMorningOf('2026-07-06'));
  return historyOf(sut, extruder.id, range);
}

/** Each entry as [due date, status]. */
function rows(entries: MaintenanceHistoryEntryReadModel[]) {
  return entries.map((entry) => [entry.dueDate, entry.status]);
}

describe('GetEquipmentMaintenanceHistoryHandler', () => {
  describe('the executions', () => {
    // Issue #110: each row names its execution and its plan row, so the
    // System Admin can delete it.
    it('lists the equipment’s executions newest first, each on time or late by its days, with its plan row', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-20');
      const first = world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
        'مسلمی',
        'فیلتر هم عوض شد',
      );
      const second = world.executed(
        extruder,
        item,
        '2026-07-08',
        tehranMorningOf('2026-07-10'),
        'رضازاده',
      );

      expect(await historyOf(sut, extruder.id)).toEqual([
        {
          kind: 'executed',
          id: second.id.asString(),
          planItemId: item.id.asString(),
          activityName: 'تعویض روغن',
          activitySpecialty: 'mechanical',
          dueDate: '2026-07-08',
          performedAt: tehranMorningOf('2026-07-10').toISOString(),
          performedBy: 'رضازاده',
          status: 'late',
          notes: null,
          daysLate: 2,
          operatingHours: null,
        },
        {
          kind: 'executed',
          id: first.id.asString(),
          planItemId: item.id.asString(),
          activityName: 'تعویض روغن',
          activitySpecialty: 'mechanical',
          dueDate: '2026-07-01',
          performedAt: tehranMorningOf('2026-07-01').toISOString(),
          performedBy: 'مسلمی',
          status: 'on_time',
          notes: 'فیلتر هم عوض شد',
          daysLate: null,
          operatingHours: null,
        },
      ]);
    });

    it('reports how many whole Tehran days late each execution was, null when on time', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-20');
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-06-29'),
      );
      world.executed(
        extruder,
        item,
        '2026-07-08',
        tehranMorningOf('2026-07-14'),
      );

      const entries = await historyOf(sut, extruder.id);

      expect(entries.map((entry) => [entry.dueDate, entry.daysLate])).toEqual([
        ['2026-07-08', 6],
        ['2026-07-01', null],
      ]);
    });

    it('keeps each execution’s status after the interval is changed', async () => {
      const { world, sut } = makeSut('2026-07-20');
      const extruder = world.equipment('اکسترودر 1');
      const item = world.planItem(
        extruder,
        world.activity('تعویض روغن'),
        30,
        '2026-07-01',
      );
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-03'),
      );
      extruder.changePlanItemInterval(
        item.id,
        IntervalDays.of(15),
        CalendarDate.fromString('2026-07-01'),
      );

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-01', 'late'],
      ]);
    });

    it('keeps the executions of a deactivated item and of retired equipment', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-20');
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );
      extruder.deactivatePlanItem(item.id, world.clock.now());
      extruder.retire(world.clock.now());

      const entries = await historyOf(sut, extruder.id);

      expect(
        entries
          .filter((entry) => entry.kind === 'executed')
          .map((entry) => entry.dueDate),
      ).toEqual(['2026-07-01']);
    });

    it('lists only this equipment’s executions', async () => {
      const { world, sut } = makeSut('2026-07-20');
      const extruder = world.equipment('اکسترودر 1');
      const press = world.equipment('پرس');
      const pressItem = world.planItem(
        press,
        world.activity('تعویض روغن'),
        7,
        '2026-07-01',
      );
      world.executed(
        press,
        pressItem,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );

      expect(await historyOf(sut, extruder.id)).toEqual([]);
    });

    it('shows the equipment’s operating hours where they were recorded', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-20');
      const record = (dueDate: string, hours: OperatingHours | null) =>
        world.executed(
          extruder,
          item,
          dueDate,
          tehranMorningOf(dueDate),
          'مسلمی',
          null,
          Identity.new(),
          hours,
        );
      record('2026-07-01', OperatingHours.of(1250.5));
      record('2026-07-08', null);

      const entries = await historyOf(sut, extruder.id);

      expect(
        entries.map((entry) => [entry.dueDate, entry.operatingHours]),
      ).toEqual([
        ['2026-07-08', null],
        ['2026-07-01', 1250.5],
      ]);
    });

    it('shows the activity’s current specialty, even one assigned after the job was done', async () => {
      const { world, sut } = makeSut('2026-07-20');
      const extruder = world.equipment('اکسترودر 1');
      const oilChange = world.activityWithoutSpecialty('تعویض روغن');
      const item = world.planItem(extruder, oilChange, 7, '2026-07-01');
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );

      const [before] = await historyOf(sut, extruder.id);
      oilChange.completeMissingSpecialty(ActivitySpecialty.electrical());
      const [after] = await historyOf(sut, extruder.id);

      expect(before.activitySpecialty).toBeNull();
      expect(after.activitySpecialty).toBe('electrical');
    });
  });

  // Issue #114: an occurrence not done by the time the next one fell due.
  describe('the missed occurrences', () => {
    it('lists each one separately, without performer, time or execution, leaving out the one still overdue (today 07/16)', async () => {
      const { sut, extruder, item } = withWeeklyOilChange('2026-07-16');

      const missed = (dueDate: string) => ({
        kind: 'missed',
        id: null,
        planItemId: item.id.asString(),
        activityName: 'تعویض روغن',
        activitySpecialty: 'mechanical',
        dueDate,
        performedAt: null,
        performedBy: null,
        status: 'missed',
        notes: null,
        daysLate: null,
        operatingHours: null,
      });
      expect(await historyOf(sut, extruder.id)).toEqual([
        missed('2026-07-08'),
        missed('2026-07-01'),
      ]);
    });

    it.each(['2026-07-01', '2026-07-05', '2026-07-07'])(
      'lists none before the next due date comes (today %s)',
      async (today) => {
        const { sut, extruder } = withWeeklyOilChange(today);

        expect(await historyOf(sut, extruder.id)).toEqual([]);
      },
    );

    it('lists an occurrence from the day the next one falls due (today 07/08)', async () => {
      const { sut, extruder } = withWeeklyOilChange('2026-07-08');

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-01', 'missed'],
      ]);
    });

    it('lists on-time, late and missed occurrences side by side', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-23');
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );
      world.executed(
        extruder,
        item,
        '2026-07-15',
        tehranMorningOf('2026-07-17'),
      );

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-15', 'late'],
        ['2026-07-08', 'missed'],
        ['2026-07-01', 'on_time'],
      ]);
    });

    it('lists a deactivated activity’s due dates only up to its deactivation (deactivated 07/20, today 07/30)', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-20');
      extruder.deactivatePlanItem(item.id, world.clock.now());
      world.clock.set(tehranMorningOf('2026-07-30'));

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-15', 'missed'],
        ['2026-07-08', 'missed'],
        ['2026-07-01', 'missed'],
      ]);
    });

    it('leaves out the due dates while the equipment was retired (done 07/01, retired 07/10, reactivated 07/20)', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-10');
      world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );
      extruder.retire(world.clock.now());
      world.clock.set(tehranMorningOf('2026-07-20'));
      extruder.reactivate(world.clock.now(), []);

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-08', 'missed'],
        ['2026-07-01', 'on_time'],
      ]);
    });

    it('lists the occurrence of an execution the System Admin deleted as missed', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-10');
      const execution = world.executed(
        extruder,
        item,
        '2026-07-01',
        tehranMorningOf('2026-07-01'),
      );
      execution.delete();
      await world.executionRepository.delete(execution);

      expect(rows(await historyOf(sut, extruder.id))).toEqual([
        ['2026-07-01', 'missed'],
      ]);
    });

    it('names a missed occurrence by its activity’s current name and specialty', async () => {
      const { sut, extruder, oilChange } = withWeeklyOilChange('2026-07-08');
      oilChange.edit(
        MaintenanceActivityName.fromString('تعویض روغن موتور'),
        ActivitySpecialty.electrical(),
      );

      const [entry] = await historyOf(sut, extruder.id);

      expect([entry.activityName, entry.activitySpecialty]).toEqual([
        'تعویض روغن موتور',
        'electrical',
      ]);
    });
  });

  describe('the order', () => {
    it('is by activity name among entries of one day', async () => {
      const { world, sut } = makeSut('2026-07-08');
      const extruder = world.equipment('اکسترودر 1');
      world.planItem(extruder, world.activity('روغن کاری'), 7, '2026-07-01');
      world.planItem(extruder, world.activity('بازدید'), 7, '2026-07-01');
      world.planItem(extruder, world.activity('پاکسازی'), 7, '2026-07-01');

      const entries = await historyOf(sut, extruder.id);

      expect(entries.map((entry) => entry.activityName)).toEqual([
        'بازدید',
        'پاکسازی',
        'روغن کاری',
      ]);
    });

    it('puts a job done on a day before an occurrence that fell due that day and was missed', async () => {
      const { world, sut } = makeSut('2026-07-20');
      const extruder = world.equipment('اکسترودر 1');
      const greasing = world.planItem(
        extruder,
        world.activity('روغن کاری'),
        7,
        '2026-07-08',
      );
      world.planItem(extruder, world.activity('بازدید'), 7, '2026-07-01');
      world.executed(
        extruder,
        greasing,
        '2026-07-08',
        tehranMorningOf('2026-07-08'),
      );

      const entries = await historyOf(sut, extruder.id);

      expect(
        entries.map((entry) => [entry.dueDate, entry.kind, entry.activityName]),
      ).toEqual([
        ['2026-07-08', 'executed', 'روغن کاری'],
        ['2026-07-08', 'missed', 'بازدید'],
        ['2026-07-01', 'missed', 'بازدید'],
      ]);
    });

    it('is by the time performed among jobs done on one day', async () => {
      const { world, sut } = makeSut('2026-07-20');
      const extruder = world.equipment('اکسترودر 1');
      const inspection = world.planItem(
        extruder,
        world.activity('بازدید'),
        7,
        '2026-07-15',
      );
      const greasing = world.planItem(
        extruder,
        world.activity('روغن کاری'),
        7,
        '2026-07-15',
      );
      world.executed(
        extruder,
        inspection,
        '2026-07-15',
        new Date('2026-07-15T05:30:00.000Z'),
      );
      world.executed(
        extruder,
        greasing,
        '2026-07-15',
        new Date('2026-07-15T08:30:00.000Z'),
      );

      const entries = await historyOf(sut, extruder.id);

      expect(entries.map((entry) => entry.activityName)).toEqual([
        'روغن کاری',
        'بازدید',
      ]);
    });
  });

  describe('a date range', () => {
    it('holds a job by the day it was done and a missed occurrence by its due date (07/05–07/10)', async () => {
      const entries = await lateFirstThenNothing(['2026-07-05', '2026-07-10']);

      expect(
        entries.map((entry) => [
          entry.dueDate,
          entry.status,
          entry.performedAt,
        ]),
      ).toEqual([
        ['2026-07-08', 'missed', null],
        ['2026-07-01', 'late', tehranMorningOf('2026-07-06').toISOString()],
      ]);
    });

    it('leaves out a job due inside it but done after it (07/01–07/04)', async () => {
      expect(await lateFirstThenNothing(['2026-07-01', '2026-07-04'])).toEqual(
        [],
      );
    });

    it('includes both of its bounds', async () => {
      const entries = await lateFirstThenNothing(['2026-07-06', '2026-07-08']);

      expect(rows(entries)).toEqual([
        ['2026-07-08', 'missed'],
        ['2026-07-01', 'late'],
      ]);
    });
  });

  // Issue #209. The weekly oil change from 1405/07/01 (2026-09-23): that
  // due date done on 07/06 at 10:00, 07/08 missed, today 07/16.
  describe('a selection of shifts', () => {
    const jobDone = '2026-09-28T10:00:00+03:30';

    function arrangement() {
      const made = makeSut('2026-10-08');
      const extruder = made.world.equipment('اکسترودر 1');
      const item = made.world.planItem(
        extruder,
        made.world.activity('تعویض روغن'),
        7,
        '2026-09-23',
      );
      made.world.executed(extruder, item, '2026-09-23', new Date(jobDone));
      const history = async (...shifts: ShiftRef[]) =>
        rows(
          await made.sut.execute(
            new GetEquipmentMaintenanceHistoryQuery(extruder.id, shifts),
          ),
        );
      return { ...made, extruder, item, history };
    }

    it('keeps the job performed during one of them and the occurrence missed on one of their dates', async () => {
      const { history } = arrangement();

      expect(await history(NIGHT_0708.ref, MORNING_0706.ref)).toEqual([
        ['2026-09-30', 'missed'],
        ['2026-09-23', 'late'],
      ]);
    });

    it('leaves out a job performed on the shift’s date but outside its time', async () => {
      const { history } = arrangement();

      expect(await history(NIGHT_0706.ref)).toEqual([]);
    });

    it('holds the start of a shift’s time and not its end', async () => {
      const { world, extruder, item, history } = arrangement();
      world.executed(extruder, item, '2026-10-07', MORNING_0706.window.end);

      expect(await history(MORNING_0706.ref)).toEqual([['2026-09-23', 'late']]);
      expect(await history(NIGHT_0706.ref)).toEqual([
        ['2026-10-07', 'on_time'],
      ]);
    });

    it('keeps a night shift’s job after midnight, and only the due date of the day the shift started on', async () => {
      const { world, extruder, item, history } = arrangement();
      world.executed(
        extruder,
        item,
        '2026-10-07',
        new Date('2026-10-01T02:00:00+03:30'),
      );
      // Daily from 1405/07/09, so that day's due date is missed by today.
      world.planItem(extruder, world.activity('بازدید'), 1, '2026-10-01');

      expect(await history(NIGHT_0708.ref)).toEqual([
        ['2026-10-07', 'on_time'],
        ['2026-09-30', 'missed'],
      ]);
      expect(await history({ date: '1405/07/09', name: 'شب' })).toEqual([
        ['2026-10-01', 'missed'],
      ]);
    });

    it('finds no due date between the chosen ones', async () => {
      const { history } = arrangement();

      expect(
        await history(
          { date: '1405/07/06', name: 'شب' },
          { date: '1405/07/10', name: 'شب' },
        ),
      ).toEqual([]);
    });

    it('is nothing when empty, without asking the calendar', async () => {
      const { history, calendar } = arrangement();

      expect(await history()).toEqual([]);
      expect(calendar.windowsAskedFor).toEqual([]);
    });

    it.each(['1405/13/40', '0000/01/01', '9999/12/29', '1300/01/01'])(
      'matches nothing for the date %s',
      async (date) => {
        const { history } = arrangement();

        expect(await history({ date, name: 'شب' })).toEqual([]);
      },
    );
  });

  describe('a range of instants', () => {
    it('keeps a job performed at either bound and drops one a millisecond outside', async () => {
      const { world, sut, extruder, item } = withWeeklyOilChange('2026-07-16');
      const done = new Date('2026-07-06T10:00:00.000Z');
      world.executed(extruder, item, '2026-07-01', done);
      const jobsWithin = async (from: number, to: number) => {
        const entries = await sut.execute(
          new GetEquipmentMaintenanceHistoryQuery(extruder.id, null, {
            from: new Date(done.getTime() + from),
            to: new Date(done.getTime() + to),
          }),
        );
        return entries.filter((entry) => entry.kind === 'executed').length;
      };

      expect(await jobsWithin(0, 0)).toBe(1);
      expect(await jobsWithin(1, 2)).toBe(0);
      expect(await jobsWithin(-2, -1)).toBe(0);
    });

    it('is refused when it starts after it ends, even within one day', async () => {
      const { sut, extruder } = withWeeklyOilChange('2026-07-16');

      await expect(
        sut.execute(
          new GetEquipmentMaintenanceHistoryQuery(extruder.id, null, {
            from: new Date('2026-07-06T10:00:00.000Z'),
            to: new Date('2026-07-06T09:00:00.000Z'),
          }),
        ),
      ).rejects.toMatchObject({ field: 'from' });
    });

    it('is refused together with shifts', async () => {
      const { sut, extruder } = withWeeklyOilChange('2026-07-16');

      await expect(
        sut.execute(
          new GetEquipmentMaintenanceHistoryQuery(
            extruder.id,
            [],
            daysRange(['2026-07-05', '2026-07-10']),
          ),
        ),
      ).rejects.toBeInstanceOf(InvalidPmHistoryRange);
    });
  });

  it('refuses unknown equipment', async () => {
    const { sut } = makeSut('2026-07-20');

    await expect(historyOf(sut, Identity.new())).rejects.toBeInstanceOf(
      EntityNotFound,
    );
  });
});
