import {
  atTehranMinute,
  isCalendarDate,
  isJalaliDate,
  jalaliDateOf,
  plusTehranDays,
  tehranCalendarDaysBetween,
  tehranClock,
  tehranJalaliDate,
  tehranMidnightOf,
} from './tehran-time';

// Tehran moved its clocks from +03:30 to +04:30 at the first midnight of
// 2022-03-22 (1401/01/02), and back on 2022-09-22, for the last time.
describe('Tehran time', () => {
  describe('over a daylight-saving change', () => {
    const before = new Date('2022-03-21T02:30:00Z');
    const after = new Date('2022-03-22T01:30:00Z');

    it('a day later is the same clock time, 23 hours on', () => {
      const next = plusTehranDays(before, 1);

      expect(next).toEqual(after);
      expect(tehranClock(before)).toBe('06:00');
      expect(tehranClock(next)).toBe('06:00');
    });

    it('a day later is 25 hours on when the clocks go back', () => {
      expect(plusTehranDays(new Date('2022-09-21T01:30:00Z'), 1)).toEqual(
        new Date('2022-09-22T02:30:00Z'),
      );
    });

    it('the days between are counted by the calendar, not by hours', () => {
      expect(tehranCalendarDaysBetween(before, after)).toBe(1);
    });

    it('a minute of the clock is found on either side', () => {
      expect(atTehranMinute(before, 18 * 60)).toEqual(
        new Date('2022-03-21T14:30:00Z'),
      );
      expect(atTehranMinute(before, (24 + 6) * 60)).toEqual(after);
    });
  });

  describe('over the end of a month and a year', () => {
    it('Esfand of an ordinary year has 29 days', () => {
      // 1405/12/29, the last day of 1405.
      const lastDay = tehranMidnightOf('1405/12/29');

      expect(lastDay).toEqual(new Date('2027-03-19T20:30:00Z'));
      expect(tehranJalaliDate(plusTehranDays(lastDay, 1))).toBe('1406/01/01');
    });

    it('a month of 31 days gives way to the next', () => {
      expect(
        tehranJalaliDate(plusTehranDays(tehranMidnightOf('1405/06/31'), 1)),
      ).toBe('1405/07/01');
    });

    it('a minute past midnight belongs to the next date', () => {
      expect(tehranJalaliDate(new Date('2027-03-20T20:29:59Z'))).toBe(
        '1405/12/29',
      );
      expect(tehranJalaliDate(new Date('2027-03-20T20:30:00Z'))).toBe(
        '1406/01/01',
      );
    });
  });

  it.each([
    ['1405/10/16', true],
    ['1403/12/30', true],
    ['1405/12/30', false],
    ['1405/13/45', false],
    ['1405-10-16', false],
  ])('the Jalali date %s exists: %p', (text, expected) => {
    expect(isJalaliDate(text)).toBe(expected);
  });

  describe('a Gregorian calendar date', () => {
    it.each([
      ['2027-01-06', '1405/10/16'],
      ['2027-03-21', '1406/01/01'],
      ['2022-03-22', '1401/01/02'],
    ])('%s is the Jalali %s', (date, jalali) => {
      expect(jalaliDateOf(date)).toBe(jalali);
    });

    it.each([
      ['2027-01-06', true],
      ['2028-02-29', true],
      ['2027-02-29', false],
      ['2027-13-01', false],
      ['2027-1-6', false],
      ['2027-01-06T00:00:00Z', false],
      ['1405/10/16', false],
    ])('%s exists: %p', (text, expected) => {
      expect(isCalendarDate(text)).toBe(expected);
    });

    it('one that does not exist is refused', () => {
      expect(() => jalaliDateOf('2027-02-29')).toThrow('2027-02-29');
    });
  });
});
