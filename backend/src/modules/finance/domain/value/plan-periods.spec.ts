import { SalesPlanRangeInvalid } from '../exceptions/sales-plan-range-invalid.exception';
import { SalesPlanRangeTooLong } from '../exceptions/sales-plan-range-too-long.exception';
import { CalendarDate } from './calendar-date.vo';
import { jalaliMonthOf, PlanPeriod, planPeriods } from './plan-periods';

const day = (iso: string) => CalendarDate.fromString(iso);
const TODAY = day('2026-12-31'); // 1405/10/10
const OPEN = { from: null, to: null };

const spans = (periods: PlanPeriod[]) =>
  periods.map((period) => [period.from.asString(), period.to.asString()]);

describe('planPeriods', () => {
  it('runs by month from this Jalali month to the last one with data, across the year', () => {
    const periods = planPeriods('month', OPEN, TODAY, day('2027-03-21'));

    expect(spans(periods)).toEqual([
      ['2026-12-22', '2027-01-20'],
      ['2027-01-21', '2027-02-19'],
      ['2027-02-20', '2027-03-20'], // Esfand 1405: 29 days
      ['2027-03-21', '2027-04-20'],
    ]);
  });

  it.each([null, day('2026-10-05')])(
    'is this month alone when nothing lies ahead (%s)',
    (until) => {
      const periods = planPeriods('month', OPEN, TODAY, until);

      expect(spans(periods)).toEqual([['2026-12-22', '2027-01-20']]);
    },
  );

  it('widens a range by month to whole months', () => {
    const asked = { from: day('2026-12-31'), to: day('2027-01-21') };

    const periods = planPeriods('month', asked, TODAY, null);

    expect(spans(periods)).toEqual([
      ['2026-12-22', '2027-01-20'],
      ['2027-01-21', '2027-02-19'],
    ]);
  });

  it('runs by day over this Jalali month, whatever lies ahead', () => {
    const days = spans(planPeriods('day', OPEN, TODAY, day('2027-03-21')));

    expect(days).toHaveLength(30);
    expect(days[0]).toEqual(['2026-12-22', '2026-12-22']);
    expect(days[29]).toEqual(['2027-01-20', '2027-01-20']);
  });

  it('runs by day to the end of the asked start’s Jalali month', () => {
    const asked = { from: day('2027-02-18'), to: null };

    const days = planPeriods('day', asked, TODAY, null);

    expect(spans(days)).toEqual([
      ['2027-02-18', '2027-02-18'],
      ['2027-02-19', '2027-02-19'],
    ]);
  });

  it('starts this month when only the end is asked', () => {
    const asked = { from: null, to: day('2026-12-23') };

    const days = planPeriods('day', asked, TODAY, null);

    expect(spans(days)).toEqual([
      ['2026-12-22', '2026-12-22'],
      ['2026-12-23', '2026-12-23'],
    ]);
  });

  it.each(['2126-12-31', '9999-12-31'])(
    'stops a default range at 120 months, however far the data goes (%s)',
    (until) => {
      expect(planPeriods('month', OPEN, TODAY, day(until))).toHaveLength(120);
    },
  );

  it('stops 120 months after an asked start whose end is not asked', () => {
    const asked = { from: day('2001-01-01'), to: null };

    expect(planPeriods('month', asked, TODAY, TODAY)).toHaveLength(120);
  });

  it.each(['day', 'month'] as const)(
    'refuses a range that ends before it starts, by %s',
    (unit) => {
      const asked = { from: day('2027-01-02'), to: day('2027-01-01') };

      expect(() => planPeriods(unit, asked, TODAY, null)).toThrow(
        SalesPlanRangeInvalid,
      );
    },
  );

  it('refuses an asked end before this month, where the range starts', () => {
    const asked = { from: null, to: day('2026-12-21') };

    expect(() => planPeriods('month', asked, TODAY, null)).toThrow(
      SalesPlanRangeInvalid,
    );
  });

  it('takes 366 days and refuses 367', () => {
    const asked = (days: number) => ({
      from: TODAY,
      to: TODAY.plusDays(days - 1),
    });

    expect(planPeriods('day', asked(366), TODAY, null)).toHaveLength(366);
    expect(() => planPeriods('day', asked(367), TODAY, null)).toThrow(
      SalesPlanRangeTooLong,
    );
  });

  it('takes an asked range of 120 months and refuses 121', () => {
    const asked = (to: string) => ({ from: TODAY, to: day(to) });

    expect(planPeriods('month', asked('2036-12-20'), TODAY, null)).toHaveLength(
      120,
    );
    expect(() =>
      planPeriods('month', asked('2036-12-31'), TODAY, null),
    ).toThrow(SalesPlanRangeTooLong);
  });
});

describe('jalaliMonthOf', () => {
  it.each([
    ['2025-03-20', '2025-02-19', '2025-03-20'], // Esfand 1403, a leap year
    ['2025-03-21', '2025-03-21', '2025-04-20'], // 1404/01/01
    ['1900-01-01', '1899-12-22', '1900-01-20'],
    ['2999-12-31', '2999-12-22', '3000-01-20'],
  ])('holds %s from %s to %s', (date, from, to) => {
    expect(spans([jalaliMonthOf(day(date))])).toEqual([[from, to]]);
  });
});
