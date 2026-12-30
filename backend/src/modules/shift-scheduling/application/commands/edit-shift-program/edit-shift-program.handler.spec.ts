import { EntityNotFound, Identity } from '@framework/domain';
import { ShiftProgramStartsTooEarly } from '@shift-scheduling/application/exceptions';
import {
  dey,
  program,
  shiftSpecs,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftProgramEdited } from '@shift-scheduling/domain/events/shift-program-edited.event';
import { ShiftProgramAlreadyStarted } from '@shift-scheduling/domain/exceptions/shift-program-already-started.exception';

import { EditShiftProgramCommand } from './edit-shift-program.command';
import { EditShiftProgramHandler } from './edit-shift-program.handler';

const NOW = dey(13, '10:00');

function makeSut(now = NOW) {
  const weekly = weeklyProgram();
  const repairs = program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(14, '06:00'),
    days: [[['صبح', '06:00', '14:00']]],
  });
  const world = shiftSchedulingWorld({ now, programs: [weekly, repairs] });
  const sut = new EditShiftProgramHandler(
    world.programs,
    world.calendar,
    world.clock,
    world.unitOfWork,
  );
  return { sut, weekly, repairs, ...world };
}

const edit = (id: Identity, startsAt: Date) =>
  new EditShiftProgramCommand(id, {
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt,
    cycleDays: 1,
    days: [shiftSpecs([['صبح', '06:00', '14:00']])],
  });

describe('EditShiftProgramHandler', () => {
  it('moves a program that has not started, recording what changed', async () => {
    const { sut, repairs, programs, unitOfWork } = makeSut();

    await sut.execute(edit(repairs.id, dey(15, '06:00')));

    expect(programs.savedEvents).toEqual([
      new ShiftProgramEdited(repairs.id.asString(), 'تعمیرات', [
        {
          field: 'startsAt',
          previousValue: dey(14, '06:00'),
          newValue: dey(15, '06:00'),
        },
      ]),
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual(['shift-calendar']);
  });

  it('judges the start by the calendar without the program itself', async () => {
    const { sut, repairs, programs } = makeSut();

    // In the program's own closed gap, but the end of the weekly morning.
    await sut.execute(
      new EditShiftProgramCommand(repairs.id, {
        name: 'تعمیرات',
        kind: 'one_time',
        startsAt: dey(14, '18:00'),
        cycleDays: 1,
        days: [[]],
      }),
    );

    const saved = await programs.get(repairs.id);
    expect(saved.startsAt()).toEqual(dey(14, '18:00'));
  });

  it('refuses a start before the current shift ends', async () => {
    const { sut, repairs, programs } = makeSut();

    await expect(
      sut.execute(edit(repairs.id, dey(13, '06:00'))),
    ).rejects.toBeInstanceOf(ShiftProgramStartsTooEarly);
    expect(programs.savedEvents).toEqual([]);
  });

  it.each([
    ['one it could have', dey(20, '06:00')],
    ['one too early', dey(12, '06:00')],
  ])(
    'refuses a started program, whatever its new start: %s',
    async (_, startsAt) => {
      const { sut, weekly, programs } = makeSut();

      await expect(
        sut.execute(edit(weekly.id, startsAt)),
      ).rejects.toBeInstanceOf(ShiftProgramAlreadyStarted);
      expect(programs.savedEvents).toEqual([]);
    },
  );

  it('refuses a started program before it looks at the new shifts', async () => {
    const { sut, weekly } = makeSut();
    const overlapping = new EditShiftProgramCommand(weekly.id, {
      name: 'برنامه هفتگی',
      kind: 'repeating',
      startsAt: dey(20, '06:00'),
      cycleDays: 1,
      days: [
        shiftSpecs([
          ['صبح', '06:00', '14:00'],
          ['عصر', '13:00', '22:00'],
        ]),
      ],
    });

    await expect(sut.execute(overlapping)).rejects.toBeInstanceOf(
      ShiftProgramAlreadyStarted,
    );
  });

  it('knows no other program', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(edit(Identity.new(), dey(14, '06:00'))),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });
});
