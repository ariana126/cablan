import {
  dey,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';

import { GetCurrentShiftHandler } from './get-current-shift.handler';

function makeSut(now: Date) {
  const world = shiftSchedulingWorld({ now, programs: [weeklyProgram()] });
  return new GetCurrentShiftHandler(
    world.calendar,
    world.clock,
    world.unitOfWork,
  );
}

describe('GetCurrentShiftHandler', () => {
  it('after midnight, is the night shift of the day before', async () => {
    const sut = makeSut(dey(17, '02:00'));

    expect(await sut.execute()).toEqual({
      date: '1405/10/16',
      name: 'شب',
      from: '18:00',
      to: '06:00',
      startsAt: dey(16, '18:00'),
      endsAt: dey(17, '06:00'),
    });
  });

  it('is nothing before the first program', async () => {
    const sut = makeSut(dey(12, '05:59'));

    expect(await sut.execute()).toBeNull();
  });
});
