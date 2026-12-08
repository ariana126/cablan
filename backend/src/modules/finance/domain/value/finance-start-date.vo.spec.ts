import { CalendarDate } from './calendar-date.vo';
import { FinanceStartDate } from './finance-start-date.vo';

describe('FinanceStartDate', () => {
  const start = FinanceStartDate.fromString('2026-10-23');

  it('includes the start day itself', () => {
    expect(start.includes(CalendarDate.fromString('2026-10-23'))).toBe(true);
  });

  it('includes a day after the start', () => {
    expect(start.includes(CalendarDate.fromString('2026-12-05'))).toBe(true);
  });

  it('excludes the day before the start', () => {
    expect(start.includes(CalendarDate.fromString('2026-10-22'))).toBe(false);
  });

  it('is not made from a date that does not exist', () => {
    expect(() => FinanceStartDate.fromString('2026-02-30')).toThrow(
      'calendar date',
    );
  });
});
