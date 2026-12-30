import {
  CurrentShiftCannotBeCorrected,
  ShiftDayNotFound,
} from '@shift-scheduling/application/exceptions';
import {
  dey,
  POWER_CUT,
  program,
  ShiftRow,
  shiftSpecs,
  weeklyProgram,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { shiftSchedulingWorld } from '@shift-scheduling/application/support/shift-scheduling-world';
import { ShiftDayCorrected } from '@shift-scheduling/domain/events/shift-day-corrected.event';
import { ShiftOutsideDay } from '@shift-scheduling/domain/exceptions/shift-outside-day.exception';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { CorrectShiftDayCommand } from './correct-shift-day.command';
import { CorrectShiftDayHandler } from './correct-shift-day.handler';

// 1405/10/16 and 1405/10/18, a Friday the weekly program leaves closed.
const DAY_16 = '2027-01-06';
const DAY_18 = '2027-01-08';

const SHORT_MORNING: readonly ShiftRow[] = [
  ['صبح', '06:00', '12:00'],
  ['شب', '18:00', '06:00'],
];

function makeSut(now: Date, programs: ShiftProgram[] = [weeklyProgram()]) {
  const world = shiftSchedulingWorld({ now, programs });
  const sut = new CorrectShiftDayHandler(
    world.corrections,
    world.calendar,
    world.clock,
    world.unitOfWork,
  );
  return { sut, ...world };
}

/** 1405/10/14: the weekly day until 18:00, then the repairs' own. */
const DAY_14 = '2027-01-04';
const cutDay = () =>
  makeSut(dey(13, '10:00'), [
    weeklyProgram(),
    program({
      name: 'تعمیرات',
      kind: 'one_time',
      startsAt: dey(14, '18:00'),
      dayStart: '18:00',
      days: [[]],
    }),
  ]);

const correct = (
  date: string,
  rows: readonly ShiftRow[],
  startsAt: Date | null = null,
) => new CorrectShiftDayCommand(date, startsAt, shiftSpecs(rows));

const WORKDAY_READING = [
  { name: 'صبح', from: '06:00', to: '18:00' },
  { name: 'شب', from: '18:00', to: '06:00' },
];
const SHORT_MORNING_READING = [
  { name: 'صبح', from: '06:00', to: '12:00' },
  { name: 'تعطیل', from: '12:00', to: '18:00' },
  { name: 'شب', from: '18:00', to: '06:00' },
];
const POWER_CUT_READING = SHORT_MORNING_READING;

describe('CorrectShiftDayHandler', () => {
  it('corrects a day already over', async () => {
    const { sut, corrections, unitOfWork } = makeSut(dey(17, '10:00'));

    await sut.execute(correct(DAY_16, POWER_CUT));

    const [saved] = await corrections.list();
    expect(saved.dayStartsAt()).toEqual(dey(16, '06:00'));
    expect(saved.dayEndsAt()).toEqual(dey(17, '06:00'));
    expect(corrections.savedEvents).toEqual([
      new ShiftDayCorrected(
        saved.id.asString(),
        '1405/10/16',
        WORKDAY_READING,
        POWER_CUT_READING,
      ),
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual(['shift-calendar']);
  });

  it('corrects the shift already over of a day whose other shift is running', async () => {
    const { sut, corrections } = makeSut(dey(16, '20:00'));

    await sut.execute(correct(DAY_16, SHORT_MORNING));

    expect(await corrections.list()).toHaveLength(1);
  });

  it.each<[string, readonly ShiftRow[]]>([
    [
      'ends sooner',
      [
        ['صبح', '06:00', '18:00'],
        ['شب', '18:00', '02:00'],
      ],
    ],
    [
      'has another name',
      [
        ['صبح', '06:00', '18:00'],
        ['عصر', '18:00', '06:00'],
      ],
    ],
    ['is gone', [['صبح', '06:00', '18:00']]],
  ])(
    'refuses a correction after which the running shift %s',
    async (_, rows) => {
      const { sut, corrections } = makeSut(dey(16, '20:00'));

      await expect(sut.execute(correct(DAY_16, rows))).rejects.toBeInstanceOf(
        CurrentShiftCannotBeCorrected,
      );
      expect(await corrections.list()).toEqual([]);
    },
  );

  it('refuses to turn the closed stretch running now into a shift', async () => {
    const { sut } = makeSut(dey(18, '20:00'));

    await expect(
      sut.execute(correct(DAY_18, [['شیفت اضافه کاری', '18:00', '22:00']])),
    ).rejects.toBeInstanceOf(CurrentShiftCannotBeCorrected);
  });

  it('corrects a day again: one correction, told from how the day last read', async () => {
    const { sut, corrections } = makeSut(dey(17, '10:00'));
    await sut.execute(correct(DAY_16, SHORT_MORNING));

    await sut.execute(correct(DAY_16, [['صبح', '06:00', '06:00']]));

    const [saved, ...others] = await corrections.list();
    expect(others).toEqual([]);
    expect(corrections.savedEvents.at(-1)).toEqual(
      new ShiftDayCorrected(
        saved.id.asString(),
        '1405/10/16',
        SHORT_MORNING_READING,
        [{ name: 'صبح', from: '06:00', to: '06:00' }],
      ),
    );
  });

  it('stores nothing when the day already has those shifts, in any order', async () => {
    const { sut, corrections } = makeSut(dey(17, '10:00'));

    await sut.execute(correct(DAY_16, WORKDAY.toReversed()));

    expect(await corrections.list()).toEqual([]);
    expect(corrections.savedEvents).toEqual([]);
  });

  it('stores nothing when a closed day is given no shifts', async () => {
    const { sut, corrections } = makeSut(dey(17, '10:00'));

    await sut.execute(correct(DAY_18, []));

    expect(await corrections.list()).toEqual([]);
  });

  it('stores an explicit «تعطیل» where the program left a gap', async () => {
    const { sut, corrections } = makeSut(dey(17, '10:00'));

    await sut.execute(correct(DAY_18, [['تعطیل', '06:00', '06:00']]));

    expect(await corrections.list()).toHaveLength(1);
  });

  it('goes back to the program’s own shifts when a corrected day is given them', async () => {
    const { sut, corrections } = makeSut(dey(17, '10:00'));
    await sut.execute(correct(DAY_16, SHORT_MORNING));

    await sut.execute(correct(DAY_16, WORKDAY));

    const [saved] = await corrections.list();
    expect(saved.shifts().toSnapshot()).toEqual(WORKDAY_READING);
    expect(corrections.savedEvents).toHaveLength(2);
  });

  it('leaves the stored correction as it was when a second one is refused', async () => {
    const { sut, corrections } = makeSut(dey(16, '20:00'));
    await sut.execute(correct(DAY_16, SHORT_MORNING));

    await expect(sut.execute(correct(DAY_16, []))).rejects.toBeInstanceOf(
      CurrentShiftCannotBeCorrected,
    );

    const [saved] = await corrections.list();
    expect(saved.shifts().toSnapshot()).toEqual([
      { name: 'صبح', from: '06:00', to: '12:00' },
      { name: 'شب', from: '18:00', to: '06:00' },
    ]);
  });

  it('refuses a shift that outlasts the day, naming its date', async () => {
    const { sut } = makeSut(dey(17, '10:00'));

    await expect(
      sut.execute(correct(DAY_16, [['شب', '02:00', '08:00']])),
    ).rejects.toMatchObject({
      constructor: ShiftOutsideDay,
      where: { date: '1405/10/16' },
    });
  });

  it('knows no day before the first program', async () => {
    const { sut } = makeSut(dey(17, '10:00'));

    await expect(sut.execute(correct('2027-01-01', []))).rejects.toMatchObject({
      constructor: ShiftDayNotFound,
      date: '1405/10/11',
    });
  });

  describe('of a date two days start on', () => {
    it('takes the first unless told which', async () => {
      const { sut, corrections } = cutDay();

      await sut.execute(correct(DAY_14, [['صبح', '06:00', '12:00']]));

      const [saved] = await corrections.list();
      expect(saved.dayStartsAt()).toEqual(dey(14, '06:00'));
      expect(saved.dayEndsAt()).toEqual(dey(14, '18:00'));
    });

    it('takes the one that starts at the instant given', async () => {
      const { sut, corrections } = cutDay();

      await sut.execute(
        correct(DAY_14, [['شب', '18:00', '02:00']], dey(14, '18:00')),
      );

      const [saved] = await corrections.list();
      expect(saved.dayStartsAt()).toEqual(dey(14, '18:00'));
    });

    it('stores nothing when it is given the shifts the cut left it', async () => {
      const { sut, corrections } = cutDay();

      await sut.execute(correct(DAY_14, [['صبح', '06:00', '18:00']]));

      expect(await corrections.list()).toEqual([]);
    });

    it('knows no day that starts at another instant', async () => {
      const { sut } = cutDay();

      await expect(
        sut.execute(correct(DAY_14, [], dey(14, '12:00'))),
      ).rejects.toBeInstanceOf(ShiftDayNotFound);
    });
  });
});
