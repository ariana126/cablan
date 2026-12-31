import { Identity } from '@framework/domain';
import {
  correctedShifts,
  dey,
  POWER_CUT,
  program,
  weeklyProgram,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { ShiftSchedulingShiftCalendarReader } from './shift-calendar-reader.binding';

function powerCut(): ShiftDayCorrection {
  return ShiftDayCorrection.fromPersistence({
    id: Identity.new(),
    dayStartsAt: dey(16, '06:00'),
    dayEndsAt: dey(17, '06:00'),
    date: '1405/10/16',
    shifts: correctedShifts('1405/10/16', '06:00', POWER_CUT),
  });
}

function makeSut(
  options: {
    now?: Date;
    programs?: readonly ShiftProgram[];
    corrections?: readonly ShiftDayCorrection[];
  } = {},
) {
  const world = shiftSchedulingWorld({
    now: options.now ?? dey(13, '10:00'),
    programs: options.programs ?? [weeklyProgram()],
    corrections: options.corrections,
  });
  return {
    sut: new ShiftSchedulingShiftCalendarReader(
      world.calendar,
      world.clock,
      world.unitOfWork,
    ),
    unitOfWork: world.unitOfWork,
    calendarLoads: jest.spyOn(world.calendar, 'read'),
  };
}

/** A Tehran clock time of 1405/07/01 (2026-09-23) or the day after it. */
function mehr(day: 1 | 2, time: string): Date {
  return new Date(`2026-09-${22 + day}T${time}:00+03:30`);
}

/** Every day alike, صبح and شب, seen on the evening of its second day. */
function onTheEveningOfTheSecondDay() {
  return makeSut({
    now: mehr(2, '20:00'),
    programs: [
      program({
        name: 'هر روز',
        kind: 'repeating',
        startsAt: mehr(1, '06:00'),
        days: [WORKDAY],
      }),
    ],
  });
}

describe('ShiftSchedulingShiftCalendarReader', () => {
  describe('the shifts of a preset', () => {
    it('are those it means at the clock’s instant, from one consistent read', async () => {
      const { sut, unitOfWork } = onTheEveningOfTheSecondDay();

      const shifts = await sut.recentShifts('previous-day');

      expect(shifts).toEqual([
        { date: '1405/07/01', name: 'شب' },
        { date: '1405/07/02', name: 'صبح' },
      ]);
      expect(unitOfWork.snapshotsRead()).toBe(1);
    });

    it('are the running shift alone for the current one', async () => {
      const { sut } = onTheEveningOfTheSecondDay();

      const shifts = await sut.recentShifts('current');

      expect(shifts).toEqual([{ date: '1405/07/02', name: 'شب' }]);
    });

    it('are none where no program covers now', async () => {
      const { sut } = makeSut({ programs: [] });

      const shifts = await sut.recentShifts('previous-day');

      expect(shifts).toEqual([]);
    });
  });

  describe('the shift of an instant', () => {
    it('is the one it falls in, under the day that shift day started, and none before the first program', async () => {
      const { sut } = makeSut();

      const shifts = await sut.shiftsAt([
        dey(13, '02:00'),
        dey(12, '18:00'),
        dey(12, '17:59'),
        dey(18, '10:00'),
        dey(11, '20:00'),
      ]);

      expect(shifts).toEqual([
        { date: '1405/10/12', name: 'شب' },
        { date: '1405/10/12', name: 'شب' },
        { date: '1405/10/12', name: 'صبح' },
        { date: '1405/10/18', name: 'تعطیل' },
        null,
      ]);
    });

    it('follows a correction of its day', async () => {
      const { sut } = makeSut({ corrections: [powerCut()] });

      const shifts = await sut.shiftsAt([dey(16, '08:00'), dey(16, '13:00')]);

      expect(shifts).toEqual([
        { date: '1405/10/16', name: 'صبح' },
        { date: '1405/10/16', name: 'تعطیل' },
      ]);
    });

    it('is worked out for many instants from one consistent read', async () => {
      const { sut, unitOfWork } = makeSut();

      await sut.shiftsAt([dey(12, '08:00'), dey(13, '08:00')]);

      expect(unitOfWork.snapshotsRead()).toBe(1);
    });
  });

  describe('the windows of shifts', () => {
    it('run from its start to its end, past midnight for a night shift', async () => {
      const { sut, unitOfWork } = makeSut({ corrections: [powerCut()] });

      const windows = await sut.windowsOf([{ date: '1405/10/16', name: 'شب' }]);

      expect(windows).toEqual([
        { start: dey(16, '18:00'), end: dey(17, '06:00') },
      ]);
      expect(unitOfWork.snapshotsRead()).toBe(1);
    });

    it('are several when the day has several stretches of that name', async () => {
      const { sut } = makeSut({
        programs: [
          program({
            name: 'دو نوبت',
            kind: 'repeating',
            startsAt: dey(12, '06:00'),
            days: [
              [
                ['صبح', '06:00', '12:00'],
                ['عصر', '14:00', '20:00'],
              ],
            ],
          }),
        ],
      });

      const windows = await sut.windowsOf([
        { date: '1405/10/13', name: 'تعطیل' },
      ]);

      expect(windows).toEqual([
        { start: dey(13, '12:00'), end: dey(13, '14:00') },
        { start: dey(13, '20:00'), end: dey(14, '06:00') },
      ]);
    });

    it('are those of every shift asked for, in time order, from one load of the calendar', async () => {
      const { sut, calendarLoads } = makeSut();

      const windows = await sut.windowsOf([
        { date: '1405/10/17', name: 'شب' },
        { date: '1405/10/16', name: 'شب' },
      ]);

      expect(windows).toEqual([
        { start: dey(16, '18:00'), end: dey(17, '06:00') },
        { start: dey(17, '22:00'), end: dey(18, '06:00') },
      ]);
      expect(calendarLoads).toHaveBeenCalledTimes(1);
    });

    it('are in time order between the shifts of one day, too', async () => {
      const { sut } = makeSut();

      const windows = await sut.windowsOf([
        { date: '1405/10/16', name: 'شب' },
        { date: '1405/10/16', name: 'صبح' },
      ]);

      expect(windows).toEqual([
        { start: dey(16, '06:00'), end: dey(16, '18:00') },
        { start: dey(16, '18:00'), end: dey(17, '06:00') },
      ]);
    });

    it('are not repeated for a shift asked for twice', async () => {
      const { sut } = makeSut();
      const night = { date: '1405/10/16', name: 'شب' };

      const windows = await sut.windowsOf([night, { ...night }]);

      expect(windows).toEqual([
        { start: dey(16, '18:00'), end: dey(17, '06:00') },
      ]);
    });

    it('leave out what a shift that does not exist would add', async () => {
      const { sut } = makeSut();

      const windows = await sut.windowsOf([
        { date: '1405/13/45', name: 'شب' },
        { date: '1405/10/16', name: 'بامداد' },
        { date: '1405/10/16', name: 'شب' },
      ]);

      expect(windows).toEqual([
        { start: dey(16, '18:00'), end: dey(17, '06:00') },
      ]);
    });

    it('are none for no shift at all', async () => {
      const { sut } = makeSut();

      expect(await sut.windowsOf([])).toEqual([]);
    });

    // A program that takes over at 18:00 cuts the running day short and begins
    // a second one on the same date.
    it('cover every shift day that starts on the date', async () => {
      const { sut } = makeSut({
        programs: [
          weeklyProgram(),
          program({
            name: 'برنامه تازه',
            kind: 'repeating',
            startsAt: dey(14, '18:00'),
            dayStart: '18:00',
            days: [[['صبح', '06:00', '18:00']]],
          }),
        ],
      });

      const windows = await sut.windowsOf([
        { date: '1405/10/14', name: 'صبح' },
      ]);

      expect(windows).toEqual([
        { start: dey(14, '06:00'), end: dey(14, '18:00') },
        { start: dey(15, '06:00'), end: dey(15, '18:00') },
      ]);
    });

    it.each([
      ['a name the day does not have', '1405/10/16', 'عصر'],
      ['a day before the first program', '1405/10/11', 'صبح'],
      ['a month and day that do not exist', '1405/13/45', 'صبح'],
      ['a 30th of Esfand outside a leap year', '1405/12/30', 'صبح'],
      ['the lowest date the format allows', '0000/00/00', 'صبح'],
      ['a year 0', '0000/01/01', 'صبح'],
      ['a name no shift has on the last year of the format', '9999/01/01', 'x'],
    ])('are none for %s', async (_case, date, name) => {
      const { sut } = makeSut();

      expect(await sut.windowsOf([{ date, name }])).toEqual([]);
    });
  });
});
