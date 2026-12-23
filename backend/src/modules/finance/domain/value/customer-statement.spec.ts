import { CalendarDate } from './calendar-date.vo';
import {
  StatementLine,
  StatementState,
  statementState,
  statementTotals,
} from './customer-statement';

const day = (iso: string) => CalendarDate.fromString(iso);
const TODAY = day('2026-12-31');
const YESTERDAY = day('2026-12-30');
const AHEAD = day('2027-01-22');
const NOTHING = {
  amount: 0n,
  settled: 0n,
  released: 0n,
  stillOwed: 0n,
  overdue: 0n,
};

/** Firm, 30,000,000, due 1405/09/15, nothing settled. */
function line(overrides: Partial<StatementLine> = {}): StatementLine {
  return {
    kind: 'firm',
    dueDate: day('2026-12-06'),
    amount: 30_000_000n,
    settled: 0n,
    released: 0n,
    counted: true,
    ...overrides,
  };
}

const instalment = line({ amount: 7_000_000n, dueDate: AHEAD });
const forecast = line({
  kind: 'forecast',
  amount: 28_000_000n,
  dueDate: AHEAD,
});

describe('statementState', () => {
  it.each<[string, StatementState, Partial<StatementLine>]>([
    ['due today', 'open', { dueDate: TODAY }],
    ['due later', 'open', { dueDate: AHEAD }],
    ['due yesterday', 'overdue', { dueDate: YESTERDAY }],
    [
      'due yesterday, partly paid',
      'overdue',
      { dueDate: YESTERDAY, settled: 29_999_999n },
    ],
    [
      'due yesterday, paid',
      'settled',
      { dueDate: YESTERDAY, settled: 30_000_000n },
    ],
    ['due later, paid', 'settled', { dueDate: AHEAD, settled: 30_000_000n }],
    [
      'partly paid and the rest released',
      'settled',
      { settled: 6_000_000n, released: 24_000_000n },
    ],
  ])('of one %s is %s', (_case, state, facts) => {
    expect(statementState(line(facts), TODAY)).toBe(state);
  });
});

describe('statementTotals', () => {
  it('adds firm and forecast up apart', () => {
    const totals = statementTotals(
      [
        line({ settled: 13_000_000n }),
        instalment,
        instalment,
        forecast,
        forecast,
      ],
      TODAY,
    );

    expect(totals).toEqual({
      firm: {
        amount: 44_000_000n,
        settled: 13_000_000n,
        released: 0n,
        stillOwed: 31_000_000n,
        overdue: 17_000_000n,
      },
      forecast: {
        amount: 56_000_000n,
        settled: 0n,
        released: 0n,
        stillOwed: 56_000_000n,
        overdue: 0n,
      },
    });
  });

  it('counts what closing released apart from what was paid', () => {
    const { firm } = statementTotals(
      [line({ released: 24_000_000n }), instalment, instalment],
      TODAY,
    );

    expect(firm).toEqual({
      amount: 44_000_000n,
      settled: 0n,
      released: 24_000_000n,
      stillOwed: 20_000_000n,
      overdue: 6_000_000n,
    });
  });

  it('leaves an uncounted line out', () => {
    expect(statementTotals([line({ counted: false })], TODAY)).toEqual({
      firm: NOTHING,
      forecast: NOTHING,
    });
  });
});
