import { CalendarDate } from './calendar-date.vo';

describe('CalendarDate', () => {
  it.each([
    '2026-02-30',
    '2026-13-01',
    '1405/09/14',
    '2026-1-5',
    '',
    '0000-01-01',
  ])('is not made from %p', (text) => {
    expect(() => CalendarDate.fromString(text)).toThrow('calendar date');
  });

  it('orders dates by the calendar', () => {
    const autumn = CalendarDate.fromString('2026-10-23');

    expect(autumn.isBefore(CalendarDate.fromString('2026-11-01'))).toBe(true);
    expect(autumn.isBefore(CalendarDate.fromString('2026-10-23'))).toBe(false);
    expect(autumn.isAfter(CalendarDate.fromString('2026-10-22'))).toBe(true);
  });

  it('moves by whole days, across a month and a year', () => {
    expect(CalendarDate.fromString('2026-12-30').plusDays(3).asString()).toBe(
      '2027-01-02',
    );
    expect(CalendarDate.fromString('2026-03-01').plusDays(-3).asString()).toBe(
      '2026-02-26',
    );
  });

  it.each([
    ['2026-12-19T20:29:59.999Z', '2026-12-19'],
    ['2026-12-19T20:30:00.000Z', '2026-12-20'],
    ['2026-06-20T19:30:00.000Z', '2026-06-20'],
    ['2026-06-20T20:30:00.000Z', '2026-06-21'],
  ])('reads %s as the Tehran day %s', (instant, day) => {
    expect(CalendarDate.inTehranOf(new Date(instant)).asString()).toBe(day);
  });
});
