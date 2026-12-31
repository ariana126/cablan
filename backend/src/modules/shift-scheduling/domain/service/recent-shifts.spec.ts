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

  it('today is every shift of the running shift day', () => {
    expect(recentShifts(weekly(), 'today', dey(17, '15:00'))).toEqual([
      ref(17, 'صبح'),
      ref(17, 'عصر'),
      ref(17, 'شب'),
    ]);
  });

  it('last-7-days is every shift of those shift days, closed time too', () => {
    expect(recentShifts(weekly(), 'last-7-days', dey(18, '10:00'))).toEqual([
      ...[12, 13, 14, 15, 16].flatMap((day) => [
        ref(day, 'صبح'),
        ref(day, 'شب'),
      ]),
      ref(17, 'صبح'),
      ref(17, 'عصر'),
      ref(17, 'شب'),
      ref(18, 'تعطیل'),
    ]);
  });

  it.each<[RecentShiftsPreset, string]>([
    ['last-7-days', '1405/11/14'],
    ['last-30-days', '1405/10/21'],
  ])('%s counts calendar dates back from today', (preset, first) => {
    // 1405/11/20: Dey has 30 days.
    const refs = recentShifts(weekly(), preset, dey(50, '10:00'));

    expect(refs[0].date).toBe(first);
    expect(refs.at(-1)?.date).toBe('1405/11/20');
  });

  it.each<RecentShiftsPreset>([
    'current',
    'previous',
    'today',
    'last-7-days',
    'last-30-days',
  ])('%s is nothing where no program covers now', (preset) => {
    expect(recentShifts(weekly(), preset, dey(12, '05:59'))).toEqual([]);
  });

  it('names each shift of a date once, though two days start on it', () => {
    const calendar = new ShiftCalendar([weeklyProgram(), nightsFrom(12)], []);

    expect(recentShifts(calendar, 'last-7-days', dey(12, '20:00'))).toEqual([
      ref(12, 'صبح'),
      ref(12, 'شب'),
    ]);
  });
});
