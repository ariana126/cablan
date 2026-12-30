import {
  dey,
  program,
  THURSDAY,
  weeklyProgram,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { ListShiftProgramsHandler } from './list-shift-programs.handler';

function makeSut(now: Date, programs: ShiftProgram[]) {
  const world = shiftSchedulingWorld({ now, programs });
  return new ListShiftProgramsHandler(world.programs, world.clock);
}

const repairs = () =>
  program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(14, '06:00'),
    days: [[['صبح', '06:00', '14:00']], []],
  });

const daily = () =>
  program({
    name: 'روزانه',
    kind: 'repeating',
    startsAt: dey(20, '06:00'),
    days: [WORKDAY],
  });

const shifts = (rows: typeof WORKDAY) => ({
  shifts: rows.map(([name, from, to]) => ({ name, from, to })),
});

async function statuses(sut: ListShiftProgramsHandler): Promise<string[]> {
  const programs = await sut.execute();
  return programs.map(({ name, status }) => `${name}: ${status}`);
}

describe('ListShiftProgramsHandler', () => {
  it('gives a program with the shifts of each cycle day', async () => {
    const weekly = weeklyProgram();
    const sut = makeSut(dey(13, '10:00'), [weekly]);

    const [listed] = await sut.execute();

    expect(listed).toEqual({
      id: weekly.id.asString(),
      name: 'برنامه هفتگی',
      kind: 'repeating',
      startsAt: dey(12, '06:00'),
      cycleDays: 7,
      status: 'running',
      days: [
        ...Array.from({ length: 5 }, () => shifts(WORKDAY)),
        shifts(THURSDAY),
        { shifts: [] },
      ],
    });
  });

  it.each([
    [
      'before any of them',
      dey(12, '05:59'),
      ['not_started', 'not_started', 'not_started'],
    ],
    [
      'while the one-time runs over the repeating one',
      dey(15, '10:00'),
      ['running', 'running', 'not_started'],
    ],
    [
      'when the one-time is over',
      dey(16, '06:00'),
      ['running', 'ended', 'not_started'],
    ],
    [
      'once a later repeating one starts',
      dey(20, '06:00'),
      ['ended', 'ended', 'running'],
    ],
  ])('tells where each stands %s', async (_, now, [weekly, once, later]) => {
    const sut = makeSut(now, [weeklyProgram(), repairs(), daily()]);

    expect(await statuses(sut)).toEqual([
      `برنامه هفتگی: ${weekly}`,
      `تعمیرات: ${once}`,
      `روزانه: ${later}`,
    ]);
  });
});
