import { Identity } from '@framework/domain';

import {
  correctedShifts,
  cycleDays,
  dey,
  program,
  ShiftRow,
  THURSDAY,
  weeklyProgram,
  WORKDAY,
} from '../../application/support/shift-program.fixtures';
import { ShiftDayCorrected } from '../events/shift-day-corrected.event';
import { ShiftDayCorrection } from '../shift-day-correction.aggregate';
import { ShiftProgram } from '../shift-program.aggregate';
import { ShiftCalendar, ShiftDay } from './shift-calendar';

const WORKDAY_TEXT = 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00';
const THURSDAY_TEXT =
  'صبح 06:00 تا 14:00، عصر 14:00 تا 22:00، شب 22:00 تا 06:00';
const CLOSED_TEXT = 'تعطیل 06:00 تا 06:00';

const read = (sut: ShiftCalendar, day: ShiftDay | null): string =>
  day === null
    ? 'هیچ'
    : sut
        .segmentsOf(day)
        .map(({ name, from, to }) => `${name.asString()} ${from} تا ${to}`)
        .join('، ');

const readAt = (sut: ShiftCalendar, day: number, time = '08:00'): string =>
  read(sut, sut.dayAt(dey(day, time)));

/** Each day of a stretch as «date program: shifts», `*` on a corrected one. */
const readDays = (sut: ShiftCalendar, from: string, to: string): string[] =>
  sut
    .daysBetween(from, to)
    .map(
      (day) =>
        `${day.date} ${day.programName ?? '-'}${day.corrected ? '*' : ''}: ${read(sut, day)}`,
    );

const repairs = (): ShiftProgram =>
  program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(14, '06:00'),
    days: [[['صبح', '06:00', '14:00']], []],
  });

/** Starts in the middle of the weekly program's day, and ends in another's. */
const eveningRepairs = (): ShiftProgram =>
  program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(14, '18:00'),
    dayStart: '18:00',
    days: [[['شب', '20:00', '04:00']]],
  });

const correction = (
  startsAt: Date,
  endsAt: Date,
  date: string,
  dayStart: string,
  rows: readonly ShiftRow[],
): ShiftDayCorrection =>
  ShiftDayCorrection.correct({
    id: Identity.new(),
    dayStartsAt: startsAt,
    dayEndsAt: endsAt,
    date,
    shifts: correctedShifts(date, dayStart, rows),
    before: [],
  });

const powerCut = (): ShiftDayCorrection =>
  correction(dey(16, '06:00'), dey(17, '06:00'), '1405/10/16', '06:00', [
    ['صبح', '06:00', '12:00'],
    ['تعطیل', '12:00', '18:00'],
    ['شب', '18:00', '06:00'],
  ]);
const POWER_CUT_TEXT =
  'صبح 06:00 تا 12:00، تعطیل 12:00 تا 18:00، شب 18:00 تا 06:00';

/**
 * Days and their segments follow one another with no overlap and no hole
 * from the calendar's first instant, and every instant finds its own.
 */
const expectPartition = (sut: ShiftCalendar, from: Date, until: Date) => {
  let expectedStart = from;
  while (expectedStart < until) {
    const day = sut.dayAt(expectedStart);
    expect(day?.startsAt).toEqual(expectedStart);
    let segmentStart = expectedStart;
    for (const segment of sut.segmentsOf(day!)) {
      expect(segment.startsAt).toEqual(segmentStart);
      expect(segment.endsAt.getTime()).toBeGreaterThan(segmentStart.getTime());
      const lastInstant = new Date(segment.endsAt.getTime() - 1);
      expect(sut.dayAt(lastInstant)).toEqual(day);
      expect(sut.segmentAt(lastInstant)).toEqual(segment);
      segmentStart = segment.endsAt;
    }
    expect(segmentStart).toEqual(day!.endsAt);
    expectedStart = day!.endsAt;
  }
};

describe('ShiftCalendar', () => {
  describe('one repeating program', () => {
    it.each([
      [12, WORKDAY_TEXT],
      [17, THURSDAY_TEXT],
      [18, CLOSED_TEXT],
      [19, WORKDAY_TEXT],
      [24, THURSDAY_TEXT],
    ])('1405/10/%i reads its cycle day', (day, text) => {
      expect(readAt(new ShiftCalendar([weeklyProgram()], []), day)).toBe(text);
    });

    it('a day carries its date, bounds and program', () => {
      const weekly = weeklyProgram();
      const sut = new ShiftCalendar([weekly], []);

      expect(sut.dayAt(dey(17, '02:00'))).toEqual({
        date: '1405/10/16',
        startsAt: dey(16, '06:00'),
        endsAt: dey(17, '06:00'),
        programId: weekly.id.asString(),
        programName: 'برنامه هفتگی',
        corrected: false,
      });
    });

    it('an instant after midnight belongs to the night shift of the day before', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(sut.segmentAt(dey(13, '02:00'))).toMatchObject({
        name: { kind: 'night' },
        startsAt: dey(12, '18:00'),
        endsAt: dey(13, '06:00'),
      });
    });

    it('a boundary belongs to the segment that starts there', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(sut.segmentAt(dey(12, '18:00'))?.name.kind).toBe('night');
    });

    it('there is nothing before the first program', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);
      const justBefore = new Date(dey(12, '06:00').getTime() - 1);

      expect(sut.segmentAt(justBefore)).toBeNull();
      expect(sut.dayAt(justBefore)).toBeNull();
      expect(sut.programAt(justBefore)).toBeNull();
    });

    it('only a gap is a closed gap, not an explicit closed shift', () => {
      const sut = new ShiftCalendar([weeklyProgram()], [powerCut()]);

      expect(sut.segmentAt(dey(16, '13:00'))).toMatchObject({
        name: { kind: 'closed' },
        closedGap: false,
      });
      expect(sut.segmentAt(dey(18, '13:00'))).toMatchObject({
        name: { kind: 'closed' },
        closedGap: true,
      });
    });

    it('days keep their clock time over a daylight-saving change', () => {
      // Tehran moved from +03:30 to +04:30 on 2022-03-22.
      const sut = new ShiftCalendar(
        [
          program({
            name: 'قدیمی',
            kind: 'repeating',
            startsAt: new Date('2022-03-21T02:30:00Z'),
            days: [WORKDAY, THURSDAY],
          }),
        ],
        [],
      );

      const day = sut.dayAt(new Date('2022-03-22T01:45:00Z'));

      expect(day).toMatchObject({
        date: '1401/01/02',
        startsAt: new Date('2022-03-22T01:30:00Z'),
        endsAt: new Date('2022-03-23T01:30:00Z'),
      });
      expect(read(sut, day)).toBe(THURSDAY_TEXT);
      expect(sut.segmentAt(new Date('2022-03-22T01:29:00Z'))).toMatchObject({
        startsAt: new Date('2022-03-21T14:30:00Z'),
        endsAt: new Date('2022-03-22T01:30:00Z'),
      });
    });
  });

  describe('several programs', () => {
    it('a one-time program hands back to the repeating one on its calendar day', () => {
      const sut = new ShiftCalendar([weeklyProgram(), repairs()], []);

      expect(readDays(sut, '1405/10/13', '1405/10/17')).toEqual([
        `1405/10/13 برنامه هفتگی: ${WORKDAY_TEXT}`,
        '1405/10/14 تعمیرات: صبح 06:00 تا 14:00، تعطیل 14:00 تا 06:00',
        `1405/10/15 تعمیرات: ${CLOSED_TEXT}`,
        `1405/10/16 برنامه هفتگی: ${WORKDAY_TEXT}`,
        `1405/10/17 برنامه هفتگی: ${THURSDAY_TEXT}`,
      ]);
    });

    it('a later repeating program supersedes the earlier one from its start', () => {
      const daily = program({
        name: 'روزانه',
        kind: 'repeating',
        startsAt: dey(16, '06:00'),
        days: [[['صبح', '06:00', '14:00']]],
      });
      const sut = new ShiftCalendar([daily, weeklyProgram()], []);

      expect(readAt(sut, 15)).toBe(WORKDAY_TEXT);
      expect(sut.programAt(dey(16, '06:00'))).toBe(daily);
      expect(readAt(sut, 17)).toBe('صبح 06:00 تا 14:00، تعطیل 14:00 تا 06:00');
      expect(sut.programAt(dey(300, '06:00'))).toBe(daily);
    });

    it('nothing follows a one-time program with no repeating one', () => {
      const sut = new ShiftCalendar([repairs()], []);

      expect(sut.dayAt(dey(15, '08:00'))).not.toBeNull();
      expect(sut.dayAt(dey(16, '06:00'))).toBeNull();
    });

    it('of two programs starting together, the one-time wins and then ends', () => {
      const oneTime = repairs();
      const repeating = program({
        name: 'روزانه',
        kind: 'repeating',
        startsAt: dey(14, '06:00'),
        days: [WORKDAY],
      });
      const sut = new ShiftCalendar([oneTime, repeating], []);

      expect(sut.programAt(dey(14, '06:00'))).toBe(oneTime);
      expect(sut.programAt(dey(16, '06:00'))).toBe(repeating);
    });

    it('of two alike programs starting together, the one defined later wins', () => {
      const earlier = repairs();
      const later = repairs();
      const sut = new ShiftCalendar([earlier, later], []);

      expect(sut.programAt(dey(14, '06:00'))).toBe(later);
    });
  });

  describe('cut days', () => {
    it('a program starting and ending mid-day leaves two shorter days', () => {
      const sut = new ShiftCalendar([weeklyProgram(), eveningRepairs()], []);

      expect(readDays(sut, '1405/10/14', '1405/10/16')).toEqual([
        '1405/10/14 برنامه هفتگی: صبح 06:00 تا 18:00',
        '1405/10/14 تعمیرات: تعطیل 18:00 تا 20:00، شب 20:00 تا 04:00، تعطیل 04:00 تا 18:00',
        '1405/10/15 برنامه هفتگی: شب 18:00 تا 06:00',
        `1405/10/16 برنامه هفتگی: ${WORKDAY_TEXT}`,
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });

    it('a shift cut by a takeover shows its clipped times', () => {
      const early = program({
        name: 'تعمیرات',
        kind: 'one_time',
        startsAt: dey(14, '10:00'),
        dayStart: '10:00',
        days: [[]],
      });
      const sut = new ShiftCalendar([weeklyProgram(), early], []);

      expect(readDays(sut, '1405/10/14', '1405/10/15')).toEqual([
        '1405/10/14 برنامه هفتگی: صبح 06:00 تا 10:00',
        '1405/10/14 تعمیرات: تعطیل 10:00 تا 10:00',
        '1405/10/15 برنامه هفتگی: صبح 10:00 تا 18:00، شب 18:00 تا 06:00',
      ]);
    });

    it('a superseded one-time program does not cut a day where it would have ended', () => {
      const daily = program({
        name: 'روزانه',
        kind: 'repeating',
        startsAt: dey(15, '06:00'),
        days: [WORKDAY],
      });
      const sut = new ShiftCalendar(
        [weeklyProgram(), eveningRepairs(), daily],
        [],
      );

      expect(sut.dayAt(dey(15, '20:00'))).toMatchObject({
        startsAt: dey(15, '06:00'),
        endsAt: dey(16, '06:00'),
      });
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });
  });

  describe('corrections', () => {
    it('a correction changes its own day only', () => {
      const sut = new ShiftCalendar([weeklyProgram()], [powerCut()]);

      expect(readAt(sut, 15)).toBe(WORKDAY_TEXT);
      expect(readAt(sut, 16)).toBe(POWER_CUT_TEXT);
      expect(readAt(sut, 17)).toBe(THURSDAY_TEXT);
      expect(readAt(sut, 23)).toBe(WORKDAY_TEXT);
      expect(sut.dayAt(dey(16, '08:00'))).toMatchObject({
        corrected: true,
        programName: 'برنامه هفتگی',
      });
      expect(sut.dayAt(dey(23, '08:00'))?.corrected).toBe(false);
    });

    it('a corrected cut day stays within its cut', () => {
      const sut = new ShiftCalendar(
        [weeklyProgram(), eveningRepairs()],
        [
          correction(
            dey(14, '06:00'),
            dey(14, '18:00'),
            '1405/10/14',
            '06:00',
            [['صبح', '06:00', '12:00']],
          ),
          correction(
            dey(15, '18:00'),
            dey(16, '06:00'),
            '1405/10/15',
            '18:00',
            [['شب', '22:00', '06:00']],
          ),
        ],
      );

      expect(readDays(sut, '1405/10/14', '1405/10/16')).toEqual([
        '1405/10/14 برنامه هفتگی*: صبح 06:00 تا 12:00، تعطیل 12:00 تا 18:00',
        '1405/10/14 تعمیرات: تعطیل 18:00 تا 20:00، شب 20:00 تا 04:00، تعطیل 04:00 تا 18:00',
        '1405/10/15 برنامه هفتگی*: تعطیل 18:00 تا 22:00، شب 22:00 تا 06:00',
        `1405/10/16 برنامه هفتگی: ${WORKDAY_TEXT}`,
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });

    it('the correction of a cut day tells it as the calendar then reads it', () => {
      const corrected = correction(
        dey(14, '06:00'),
        dey(14, '18:00'),
        '1405/10/14',
        '06:00',
        [['صبح', '08:00', '12:00']],
      );
      const sut = new ShiftCalendar(
        [weeklyProgram(), eveningRepairs()],
        [corrected],
      );

      const [event] = corrected.releaseEvents() as ShiftDayCorrected[];

      const reading = sut
        .segmentsOf(sut.dayAt(dey(14, '08:00'))!)
        .map(({ name, from, to }) => ({ name: name.asString(), from, to }));
      expect(event.after).toEqual(reading);
      expect(reading).toEqual([
        { name: 'تعطیل', from: '06:00', to: '08:00' },
        { name: 'صبح', from: '08:00', to: '12:00' },
        { name: 'تعطیل', from: '12:00', to: '18:00' },
      ]);
    });

    it('a corrected cut day keeps its end when the program that cut it is cancelled', () => {
      const sut = new ShiftCalendar(
        [weeklyProgram()],
        [
          correction(
            dey(14, '06:00'),
            dey(14, '18:00'),
            '1405/10/14',
            '06:00',
            [['صبح', '06:00', '12:00']],
          ),
        ],
      );

      expect(readDays(sut, '1405/10/14', '1405/10/15')).toEqual([
        '1405/10/14 برنامه هفتگی*: صبح 06:00 تا 12:00، تعطیل 12:00 تا 18:00',
        '1405/10/14 برنامه هفتگی: شب 18:00 تا 06:00',
        `1405/10/15 برنامه هفتگی: ${WORKDAY_TEXT}`,
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });

    it('a program that starts strictly inside a corrected day cuts it', () => {
      const cutter = program({
        name: 'تعمیرات',
        kind: 'one_time',
        startsAt: dey(16, '12:00'),
        dayStart: '12:00',
        days: [[]],
      });
      const sut = new ShiftCalendar([weeklyProgram(), cutter], [powerCut()]);

      expect(readDays(sut, '1405/10/16', '1405/10/17')).toEqual([
        '1405/10/16 برنامه هفتگی*: صبح 06:00 تا 12:00',
        '1405/10/16 تعمیرات: تعطیل 12:00 تا 12:00',
        '1405/10/17 برنامه هفتگی: صبح 12:00 تا 14:00، عصر 14:00 تا 22:00، شب 22:00 تا 06:00',
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });

    it.each([dey(16, '06:00'), dey(15, '18:00')])(
      'a correction wins over a program defined later that starts by its day (%p)',
      (startsAt) => {
        const dayStart = startsAt < dey(16, '00:00') ? '18:00' : '06:00';
        const later = program({
          name: 'روزانه',
          kind: 'repeating',
          startsAt,
          dayStart,
          days: [[]],
        });
        const sut = new ShiftCalendar([weeklyProgram(), later], [powerCut()]);

        expect(readAt(sut, 16)).toBe(POWER_CUT_TEXT);
        expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
      },
    );

    it('a correction outlives the program whose day it corrected', () => {
      const corrected = correction(
        dey(14, '18:00'),
        dey(15, '18:00'),
        '1405/10/14',
        '18:00',
        [['شیفت ۲', '18:00', '18:00']],
      );
      const sut = new ShiftCalendar([weeklyProgram()], [corrected]);

      expect(readDays(sut, '1405/10/14', '1405/10/16')).toEqual([
        '1405/10/14 برنامه هفتگی: صبح 06:00 تا 18:00',
        '1405/10/14 برنامه هفتگی*: شیفت 2 18:00 تا 18:00',
        '1405/10/15 برنامه هفتگی: شب 18:00 تا 06:00',
        `1405/10/16 برنامه هفتگی: ${WORKDAY_TEXT}`,
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });

    it('a corrected day with no program left has no program', () => {
      const sut = new ShiftCalendar([], [powerCut()]);

      expect(sut.daysBetween('1405/10/01', '1405/10/30')).toEqual([
        {
          date: '1405/10/16',
          startsAt: dey(16, '06:00'),
          endsAt: dey(17, '06:00'),
          programId: null,
          programName: null,
          corrected: true,
        },
      ]);
    });

    it('of two corrections that came to overlap, the later day takes over', () => {
      // 1405/10/14 was corrected, a program was put at its 18:00, that
      // program's day was corrected too, and the program was then cancelled.
      const wholeDay = correction(
        dey(14, '06:00'),
        dey(15, '06:00'),
        '1405/10/14',
        '06:00',
        [['صبح', '06:00', '06:00']],
      );
      const evening = correction(
        dey(14, '18:00'),
        dey(14, '22:00'),
        '1405/10/14',
        '18:00',
        [['عصر', '18:00', '22:00']],
      );
      const sut = new ShiftCalendar([weeklyProgram()], [evening, wholeDay]);

      expect(readDays(sut, '1405/10/14', '1405/10/14')).toEqual([
        '1405/10/14 برنامه هفتگی*: صبح 06:00 تا 18:00',
        '1405/10/14 برنامه هفتگی*: عصر 18:00 تا 22:00',
        '1405/10/14 برنامه هفتگی*: صبح 22:00 تا 06:00',
      ]);
      expectPartition(sut, dey(12, '06:00'), dey(20, '06:00'));
    });
  });

  describe('days between two dates', () => {
    it('are those that start on them, across a stretch no program covers', () => {
      const later = program({
        name: 'روزانه',
        kind: 'repeating',
        startsAt: dey(18, '06:00'),
        days: [WORKDAY],
      });
      const sut = new ShiftCalendar([repairs(), later], []);

      const dates = sut
        .daysBetween('1405/10/15', '1405/10/19')
        .map(({ date }) => date);

      expect(dates).toEqual(['1405/10/15', '1405/10/18', '1405/10/19']);
    });

    it('a date that does not exist is refused', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(() => sut.daysBetween('1405/13/01', '1405/13/02')).toThrow(
        '1405/13/01',
      );
    });
  });

  describe('segment ends', () => {
    it('begin with the end of the segment in progress', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(sut.segmentEnds(dey(16, '20:00'), 4)).toEqual([
        dey(17, '06:00'),
        dey(17, '14:00'),
        dey(17, '22:00'),
        dey(18, '06:00'),
      ]);
    });

    it('stop where the calendar does, and begin where it does', () => {
      const sut = new ShiftCalendar([repairs()], []);

      expect(sut.segmentEnds(dey(1, '00:00'), 10)).toEqual([
        dey(14, '14:00'),
        dey(15, '06:00'),
        dey(16, '06:00'),
      ]);
    });
  });

  describe('where a program may start', () => {
    const now = dey(13, '10:00');

    it.each([
      ['the end of the current shift', dey(13, '18:00'), true],
      ['the end of a later shift', dey(17, '14:00'), true],
      ['the end of a shift already over', dey(12, '18:00'), false],
      ['the start of the current shift', dey(13, '06:00'), false],
      ['now, inside the current shift', now, false],
      ['the middle of a later shift', dey(14, '10:00'), false],
    ])('%s: %p → %p', (_, startsAt, expected) => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(sut.canProgramStartAt(startsAt, now)).toBe(expected);
    });

    it('a shift that starts now has to end first', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);

      expect(sut.canProgramStartAt(dey(13, '18:00'), dey(13, '18:00'))).toBe(
        false,
      );
    });

    it('the first program starts at any instant not in the past', () => {
      const sut = new ShiftCalendar([], []);

      expect(sut.canProgramStartAt(now, now)).toBe(true);
      expect(sut.canProgramStartAt(dey(13, '10:01'), now)).toBe(true);
      expect(sut.canProgramStartAt(dey(13, '09:59'), now)).toBe(false);
    });

    it('with the first program still ahead, any instant before it will do', () => {
      const sut = new ShiftCalendar([weeklyProgram()], []);
      const early = dey(10, '10:00');

      expect(sut.canProgramStartAt(dey(11, '07:15'), early)).toBe(true);
      expect(sut.canProgramStartAt(dey(12, '06:00'), early)).toBe(true);
      expect(sut.canProgramStartAt(dey(12, '07:15'), early)).toBe(false);
      expect(sut.canProgramStartAt(dey(9, '06:00'), early)).toBe(false);
    });

    it('a correction no program covers any more does not stand in the way', () => {
      const sut = new ShiftCalendar([], [powerCut()]);

      expect(sut.canProgramStartAt(dey(16, '10:00'), now)).toBe(true);
    });

    it('a corrected shift running now has to end first, program or not', () => {
      const sut = new ShiftCalendar([], [powerCut()]);
      const running = dey(16, '10:00');

      expect(sut.canProgramStartAt(dey(16, '11:00'), running)).toBe(false);
      expect(sut.canProgramStartAt(dey(16, '12:00'), running)).toBe(true);
    });

    it('an edited program is judged without itself', () => {
      const edited = repairs();
      const sut = new ShiftCalendar([weeklyProgram(), edited], []);

      // 18:00 is inside the edited program's own closed gap.
      expect(sut.canProgramStartAt(dey(14, '18:00'), now)).toBe(false);
      expect(
        sut.without(edited.id).canProgramStartAt(dey(14, '18:00'), now),
      ).toBe(true);
    });
  });

  it('days begin at the clock time of a program that starts at midnight', () => {
    const sut = new ShiftCalendar(
      [
        ShiftProgram.define({
          id: Identity.new(),
          name: 'نیمه شب',
          kind: 'repeating',
          startsAt: dey(12, '00:00'),
          cycleDays: 1,
          days: cycleDays('00:00', [[['شب', '22:00', '00:00']]]),
        }),
      ],
      [],
    );

    expect(readAt(sut, 13)).toBe('تعطیل 00:00 تا 22:00، شب 22:00 تا 00:00');
  });
});
