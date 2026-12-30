import {
  dey,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftProgramCancelled } from '@shift-scheduling/domain/events/shift-program-cancelled.event';
import { ShiftProgramAlreadyStarted } from '@shift-scheduling/domain/exceptions/shift-program-already-started.exception';

import { CancelShiftProgramCommand } from './cancel-shift-program.command';
import { CancelShiftProgramHandler } from './cancel-shift-program.handler';

function makeSut(now: Date) {
  const weekly = weeklyProgram();
  const world = shiftSchedulingWorld({ now, programs: [weekly] });
  const sut = new CancelShiftProgramHandler(
    world.programs,
    world.clock,
    world.unitOfWork,
  );
  return { sut, weekly, ...world };
}

describe('CancelShiftProgramHandler', () => {
  it('removes a program that has not started, recording it as it stood', async () => {
    const { sut, weekly, programs, unitOfWork } = makeSut(dey(12, '05:59'));

    await sut.execute(new CancelShiftProgramCommand(weekly.id));

    expect(await programs.list()).toEqual([]);
    expect(programs.savedEvents).toEqual([
      new ShiftProgramCancelled(weekly.id.asString(), weekly.toSnapshot()),
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual(['shift-calendar']);
  });

  it('refuses one from the instant it starts', async () => {
    const { sut, weekly, programs } = makeSut(dey(12, '06:00'));

    await expect(
      sut.execute(new CancelShiftProgramCommand(weekly.id)),
    ).rejects.toBeInstanceOf(ShiftProgramAlreadyStarted);
    expect(await programs.list()).toEqual([weekly]);
  });
});
