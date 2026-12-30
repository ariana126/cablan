import { Identity } from '@framework/domain';
import {
  correctedShifts,
  dey,
  POWER_CUT,
  program,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';

import { GetShiftDaysHandler } from './get-shift-days.handler';
import { GetShiftDaysQuery } from './get-shift-days.query';

function makeSut() {
  const repairs = program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(17, '06:00'),
    days: [[]],
  });
  const world = shiftSchedulingWorld({
    now: dey(13, '10:00'),
    programs: [weeklyProgram(), repairs],
    corrections: [
      ShiftDayCorrection.fromPersistence({
        id: Identity.new(),
        dayStartsAt: dey(16, '06:00'),
        dayEndsAt: dey(17, '06:00'),
        date: '1405/10/16',
        shifts: correctedShifts('1405/10/16', '06:00', POWER_CUT),
      }),
    ],
  });
  return {
    sut: new GetShiftDaysHandler(world.calendar, world.unitOfWork),
    repairs,
    ...world,
  };
}

describe('GetShiftDaysHandler', () => {
  it('gives the days that start on the Gregorian dates asked for', async () => {
    const { sut, unitOfWork } = makeSut();

    const days = await sut.execute(
      new GetShiftDaysQuery('2027-01-06', '2027-01-07', null),
    );

    expect(days).toEqual([
      {
        date: '1405/10/16',
        startsAt: dey(16, '06:00'),
        endsAt: dey(17, '06:00'),
        programName: 'برنامه هفتگی',
        corrected: true,
        segments: [
          {
            name: 'صبح',
            from: '06:00',
            to: '12:00',
            startsAt: dey(16, '06:00'),
            endsAt: dey(16, '12:00'),
            closedGap: false,
          },
          {
            name: 'تعطیل',
            from: '12:00',
            to: '18:00',
            startsAt: dey(16, '12:00'),
            endsAt: dey(16, '18:00'),
            closedGap: false,
          },
          {
            name: 'شب',
            from: '18:00',
            to: '06:00',
            startsAt: dey(16, '18:00'),
            endsAt: dey(17, '06:00'),
            closedGap: false,
          },
        ],
      },
      {
        date: '1405/10/17',
        startsAt: dey(17, '06:00'),
        endsAt: dey(18, '06:00'),
        programName: 'تعمیرات',
        corrected: false,
        segments: [
          {
            name: 'تعطیل',
            from: '06:00',
            to: '06:00',
            startsAt: dey(17, '06:00'),
            endsAt: dey(18, '06:00'),
            closedGap: true,
          },
        ],
      },
    ]);
    expect(unitOfWork.snapshotsRead()).toBe(1);
  });

  it('reads the calendar as if a program did not exist', async () => {
    const { sut, repairs } = makeSut();

    const [day] = await sut.execute(
      new GetShiftDaysQuery('2027-01-07', '2027-01-07', repairs.id),
    );

    expect(day.programName).toBe('برنامه هفتگی');
    expect(day.segments.map(({ name }) => name)).toEqual(['صبح', 'عصر', 'شب']);
  });
});
