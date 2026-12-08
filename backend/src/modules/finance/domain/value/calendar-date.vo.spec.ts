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
});
