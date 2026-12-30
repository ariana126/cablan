import { Identity } from '@framework/domain';
import { ShiftProgramStartsTooEarly } from '@shift-scheduling/application/exceptions';
import { PlannedShiftProgram } from '@shift-scheduling/application/service/planned-shift-program';
import {
  dey,
  ShiftRow,
  shiftSpecs,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftProgramDefined } from '@shift-scheduling/domain/events/shift-program-defined.event';
import { ShiftOutsideDay } from '@shift-scheduling/domain/exceptions/shift-outside-day.exception';
import { ShiftsOverlap } from '@shift-scheduling/domain/exceptions/shifts-overlap.exception';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { DefineShiftProgramCommand } from './define-shift-program.command';
import { DefineShiftProgramHandler } from './define-shift-program.handler';

const NOW = dey(13, '10:00');

function makeSut(programs: readonly ShiftProgram[], now = NOW) {
  const world = shiftSchedulingWorld({ now, programs });
  const sut = new DefineShiftProgramHandler(
    world.programs,
    world.calendar,
    world.clock,
    world.unitOfWork,
  );
  return { sut, ...world };
}

function repairs(
  startsAt: Date,
  firstDay: readonly ShiftRow[] = [['صبح', '06:00', '14:00']],
): DefineShiftProgramCommand {
  const planned: PlannedShiftProgram = {
    name: 'تعمیرات ۲',
    kind: 'one_time',
    startsAt,
    cycleDays: 2,
    days: [shiftSpecs(firstDay), []],
  };
  return new DefineShiftProgramCommand(planned);
}

describe('DefineShiftProgramHandler', () => {
  it('defines a program from the end of a later shift, answering its id', async () => {
    const { sut, programs } = makeSut([weeklyProgram()]);

    const { id } = await sut.execute(repairs(dey(14, '06:00')));

    const saved = await programs.get(Identity.fromString(id));
    expect(saved.startsAt()).toEqual(dey(14, '06:00'));
    expect(programs.savedEvents).toEqual([
      new ShiftProgramDefined(id, {
        name: 'تعمیرات 2',
        kind: 'one_time',
        startsAt: dey(14, '06:00'),
        cycleDays: 2,
        days: [[{ name: 'صبح', from: '06:00', to: '14:00' }], []],
      }),
    ]);
  });

  it.each([
    ['at the end of a shift already over', dey(12, '18:00')],
    ['in the middle of a later shift', dey(14, '10:00')],
  ])('refuses a start %s', async (_, startsAt) => {
    const { sut, programs } = makeSut([weeklyProgram()]);

    await expect(sut.execute(repairs(startsAt, []))).rejects.toBeInstanceOf(
      ShiftProgramStartsTooEarly,
    );
    expect(await programs.list()).toHaveLength(1);
  });

  it('takes any start still ahead for the very first program, and none in the past', async () => {
    const { sut } = makeSut([]);

    await expect(
      sut.execute(repairs(dey(13, '10:17'), [])),
    ).resolves.toMatchObject({ id: expect.any(String) as unknown });
    await expect(
      makeSut([]).sut.execute(repairs(dey(13, '09:59'), [])),
    ).rejects.toBeInstanceOf(ShiftProgramStartsTooEarly);
  });

  it('refuses shifts that overlap or outlast their day, naming the cycle day', async () => {
    const { sut } = makeSut([]);

    await expect(
      sut.execute(
        repairs(dey(14, '06:00'), [
          ['صبح', '06:00', '14:00'],
          ['عصر', '13:00', '22:00'],
        ]),
      ),
    ).rejects.toMatchObject({
      constructor: ShiftsOverlap,
      where: { dayIndex: 1 },
      first: 'صبح',
      second: 'عصر',
    });
    await expect(
      sut.execute(repairs(dey(14, '06:00'), [['شب', '02:00', '08:00']])),
    ).rejects.toBeInstanceOf(ShiftOutsideDay);
  });

  it('checks and saves while holding the calendar', async () => {
    const { sut, unitOfWork } = makeSut([]);

    await sut.execute(repairs(dey(14, '06:00')));

    expect(unitOfWork.lockKeysTaken()).toEqual(['shift-calendar']);
  });
});
