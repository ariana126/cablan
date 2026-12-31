import { Identity } from '@framework/domain';
import {
  correctedShifts,
  dey,
  program,
  weeklyProgram,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';

import { recentShifts, RecentShiftsPreset } from './recent-shifts';
import { ShiftCalendar } from './shift-calendar';

const weekly = () => new ShiftCalendar([weeklyProgram()], []);

const ref = (day: number, name: string) => ({ date: `1405/10/${day}`, name });
const bahman = (day: string, name: string) => ({
  date: `1405/11/${day}`,
  name,
});

/** 1405/10/16 with a closed stretch written into its afternoon. */
function afternoonClosed(): ShiftCalendar {
  const correction = ShiftDayCorrection.fromPersistence({
    id: Identity.new(),
    dayStartsAt: dey(16, '06:00'),
    dayEndsAt: dey(17, '06:00'),
    date: '1405/10/16',
    shifts: correctedShifts('1405/10/16', '06:00', [
      ['صبح', '06:00', '14:00'],
      ['تعطیل', '14:00', '18:00'],
      ['شب', '18:00', '06:00'],
    ]),
  });
  return new ShiftCalendar([weeklyProgram()], [correction]);
}

/** A day of work, then nine closed ones. */
function mostlyClosed(): ShiftCalendar {
  const rarely = program({
    name: 'کم کار',
    kind: 'repeating',
    startsAt: dey(12, '06:00'),
    days: [WORKDAY, [], [], [], [], [], [], [], [], []],
  });
  return new ShiftCalendar([rarely], []);
}

/** Work on 1405/10/12, then nothing but closed days. */
function shutDown(): ShiftCalendar {
  const lastDay = program({
    name: 'روز آخر',
    kind: 'one_time',
    startsAt: dey(12, '06:00'),
    days: [WORKDAY],
  });
  const closed = program({
    name: 'تعطیلی',
    kind: 'repeating',
    startsAt: dey(13, '06:00'),
    days: [[]],
  });
  return new ShiftCalendar([lastDay, closed], []);
}

/**
 * A day of repairs from noon of 1405/10/15, which cuts the weekly day before it
 * and the one after, and is itself a second shift day of the 15th.
 */
function repairsFromNoon(): ShiftCalendar {
  const repairs = program({
    name: 'تعمیرات',
    kind: 'one_time',
    startsAt: dey(15, '12:00'),
    dayStart: '12:00',
    days: [
      [
        ['صبح', '12:00', '16:00'],
        ['شب', '22:00', '04:00'],
      ],
    ],
  });
  return new ShiftCalendar([weeklyProgram(), repairs], []);
}

/** Takes over at 18:00, so a second shift day starts on that date. */
function nightsFrom(day: number) {
  return program({
    name: 'شبانه',
    kind: 'repeating',
    startsAt: dey(day, '18:00'),
    dayStart: '18:00',
    days: [
      [
        ['شب', '18:00', '06:00'],
        ['صبح', '06:00', '18:00'],
      ],
    ],
  });
}

describe('recentShifts', () => {
  it('current is the running shift, under the date its day started on', () => {
    expect(recentShifts(weekly(), 'current', dey(17, '03:00'))).toEqual([
      ref(16, 'شب'),
    ]);
  });

  it('current at a closed hour is that day’s «تعطیل»', () => {
    expect(recentShifts(weekly(), 'current', dey(18, '10:00'))).toEqual([
      ref(18, 'تعطیل'),
    ]);
  });

  it('previous is the shift before the running one', () => {
    expect(recentShifts(weekly(), 'previous', dey(16, '20:00'))).toEqual([
      ref(16, 'صبح'),
    ]);
  });

  it.each([
    ['the evening of that day', dey(16, '20:00')],
    ['the small hours after it', dey(17, '03:00')],
  ])('previous skips a written «تعطیل», asked in %s', (_, now) => {
    expect(recentShifts(afternoonClosed(), 'previous', now)).toEqual([
      ref(16, 'صبح'),
    ]);
  });

  it.each([
    ['on a closed day', dey(18, '10:00')],
    ['in the first shift after it', dey(19, '07:00')],
  ])('previous skips closed gaps, asked %s', (_, now) => {
    expect(recentShifts(weekly(), 'previous', now)).toEqual([ref(17, 'شب')]);
  });

  it('previous looks back over 7 shift days and no more', () => {
    const calendar = mostlyClosed();

    expect(recentShifts(calendar, 'previous', dey(19, '10:00'))).toEqual([
      ref(12, 'شب'),
    ]);
    expect(recentShifts(calendar, 'previous', dey(20, '10:00'))).toEqual([]);
  });

  it('previous reaches a shift day far back across days no program covers', () => {
    const once = (day: number) =>
      program({
        name: `یک‌باره ${day}`,
        kind: 'one_time',
        startsAt: dey(day, '06:00'),
        days: [WORKDAY],
      });
    const calendar = new ShiftCalendar([once(12), once(25)], []);

    expect(recentShifts(calendar, 'previous', dey(25, '10:00'))).toEqual([
      ref(12, 'شب'),
    ]);
  });

  it('previous takes the day before, though it has the running day’s date', () => {
    const calendar = new ShiftCalendar([weeklyProgram(), nightsFrom(12)], []);

    expect(recentShifts(calendar, 'previous', dey(12, '20:00'))).toEqual([
      ref(12, 'صبح'),
    ]);
  });

  it('previous takes nothing of a later shift day of the same date', () => {
    const calendar = new ShiftCalendar([weeklyProgram(), nightsFrom(13)], []);

    expect(recentShifts(calendar, 'previous', dey(13, '10:00'))).toEqual([
      ref(12, 'شب'),
    ]);
  });

  it('previous is nothing in the first shift of the first program', () => {
    expect(recentShifts(weekly(), 'previous', dey(12, '10:00'))).toEqual([]);
  });

  it('previous-day is the day of work before the running shift', () => {
    expect(recentShifts(weekly(), 'previous-day', dey(16, '20:00'))).toEqual([
      ref(15, 'شب'),
      ref(16, 'صبح'),
    ]);
  });

  it.each([
    ['in the first shift after a closed day', dey(19, '08:00')],
    ['during the closed day itself', dey(18, '10:00')],
  ])('previous-day skips closed gaps, asked %s', (_, now) => {
    expect(recentShifts(weekly(), 'previous-day', now)).toEqual([
      ref(17, 'صبح'),
      ref(17, 'عصر'),
      ref(17, 'شب'),
    ]);
  });

  it('previous-day skips a written «تعطیل» and keeps whole the shift that fills the day', () => {
    expect(
      recentShifts(afternoonClosed(), 'previous-day', dey(16, '20:00')),
    ).toEqual([ref(15, 'صبح'), ref(15, 'شب'), ref(16, 'صبح')]);
  });

  it('previous-day is nothing in the first shift of the first program', () => {
    expect(recentShifts(weekly(), 'previous-day', dey(12, '08:00'))).toEqual(
      [],
    );
  });

  it('previous-day is what there is when less than a day of work exists', () => {
    expect(recentShifts(weekly(), 'previous-day', dey(12, '20:00'))).toEqual([
      ref(12, 'صبح'),
    ]);
  });

  it('previous-day looks back over 31 shift days and no more', () => {
    const calendar = shutDown();

    // 1405/11/13 and 1405/11/14.
    expect(recentShifts(calendar, 'previous-day', dey(43, '10:00'))).toEqual([
      ref(12, 'صبح'),
      ref(12, 'شب'),
    ]);
    expect(recentShifts(calendar, 'previous-day', dey(44, '10:00'))).toEqual(
      [],
    );
  });

  // dey(47) is 1405/11/17, the first day of the program's cycle.
  it('previous-week is every shift of the 7 days before the running one, closed time too', () => {
    const refs = recentShifts(weekly(), 'previous-week', dey(47, '08:00'));

    expect(refs[0]).toEqual(bahman('10', 'صبح'));
    expect(refs.at(-1)).toEqual(bahman('16', 'تعطیل'));
    expect(refs.map(({ date }) => date)).not.toContain('1405/11/09');
  });

  it('previous-month is every shift of the 30 days before the running one', () => {
    const refs = recentShifts(weekly(), 'previous-month', dey(47, '08:00'));

    expect(refs[0]).toEqual(ref(17, 'صبح'));
    expect(refs.at(-1)).toEqual(bahman('16', 'تعطیل'));
    expect(refs).toContainEqual(bahman('09', 'تعطیل'));
    expect(refs).not.toContainEqual(ref(16, 'شب'));
  });

  it('previous-week leaves out a shift that started before the window', () => {
    const refs = recentShifts(weekly(), 'previous-week', dey(26, '20:00'));

    expect(refs[0]).toEqual(ref(19, 'شب'));
    expect(refs.at(-1)).toEqual(ref(26, 'صبح'));
    expect(refs).not.toContainEqual(ref(19, 'صبح'));
  });

  // Uncut, the two clipped mornings would fill the day without the night of the 14th.
  it('previous-day counts only what is left of a shift that a program change clipped', () => {
    expect(
      recentShifts(repairsFromNoon(), 'previous-day', dey(16, '20:00')),
    ).toEqual([ref(14, 'شب'), ref(15, 'صبح'), ref(15, 'شب'), ref(16, 'صبح')]);
  });

  it('previous-week names each shift once across a program change, in time order', () => {
    expect(
      recentShifts(repairsFromNoon(), 'previous-week', dey(16, '20:00')),
    ).toEqual([
      ...[12, 13, 14].flatMap((day) => [ref(day, 'صبح'), ref(day, 'شب')]),
      ref(15, 'صبح'),
      ref(15, 'تعطیل'),
      ref(15, 'شب'),
      ref(16, 'صبح'),
    ]);
  });

  it.each<RecentShiftsPreset>([
    'current',
    'previous',
    'previous-day',
    'previous-week',
    'previous-month',
  ])('%s is nothing where no program covers now', (preset) => {
    expect(recentShifts(weekly(), preset, dey(12, '05:59'))).toEqual([]);
    expect(
      recentShifts(new ShiftCalendar([], []), preset, dey(12, '10:00')),
    ).toEqual([]);
  });

  it('names each shift of a date once, though two days start on it', () => {
    const calendar = new ShiftCalendar([weeklyProgram(), nightsFrom(12)], []);

    expect(recentShifts(calendar, 'previous-week', dey(13, '20:00'))).toEqual([
      ref(12, 'صبح'),
      ref(12, 'شب'),
    ]);
  });
});
