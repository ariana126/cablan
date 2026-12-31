import {
  dey,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';

import { ListRecentShiftsHandler } from './list-recent-shifts.handler';
import { ListRecentShiftsQuery } from './list-recent-shifts.query';

describe('ListRecentShiftsHandler', () => {
  it('resolves the preset at the clock’s instant, on one snapshot', async () => {
    const world = shiftSchedulingWorld({
      now: dey(16, '20:00'),
      programs: [weeklyProgram()],
    });
    const sut = new ListRecentShiftsHandler(
      world.calendar,
      world.clock,
      world.unitOfWork,
    );

    const shifts = await sut.execute(new ListRecentShiftsQuery('previous'));

    expect(shifts).toEqual([{ date: '1405/10/16', name: 'صبح' }]);
    expect(world.unitOfWork.snapshotsRead()).toBe(1);
  });
});
