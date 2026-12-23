import { stillOwed } from './account-amounts';
import { CalendarDate } from './calendar-date.vo';
import { ObligationKind } from './obligation';

export const STATEMENT_STATES = ['open', 'overdue', 'settled'] as const;
/** Where an obligation of the statement stands (area 8, design §5.2). */
export type StatementState = (typeof STATEMENT_STATES)[number];

/** One obligation of a customer's statement; amounts in Rial. */
export interface StatementLine {
  readonly kind: ObligationKind;
  readonly dueDate: CalendarDate;
  readonly amount: bigint;
  /** What was paid of it. */
  readonly settled: bigint;
  /** What closing its pro-forma released (area 7b): neither paid nor owed. */
  readonly released: bigint;
  /** Whether the totals count it: not when its document is another customer's now, or gone. */
  readonly counted: boolean;
}

/** `amount` is `settled`, `released` and `stillOwed` together; `overdue` is the part of `stillOwed` due before today. */
export interface StatementTotals {
  readonly amount: bigint;
  readonly settled: bigint;
  readonly released: bigint;
  readonly stillOwed: bigint;
  readonly overdue: bigint;
}

/** Settled once nothing is owed, however late; its due day itself is not overdue. */
export function statementState(
  line: StatementLine,
  today: CalendarDate,
): StatementState {
  if (owedOn(line) === 0n) return 'settled';
  return line.dueDate.isBefore(today) ? 'overdue' : 'open';
}

/** The counted lines' totals, firm and forecast apart. */
export function statementTotals(
  lines: readonly StatementLine[],
  today: CalendarDate,
): { firm: StatementTotals; forecast: StatementTotals } {
  const totalsOf = (kind: ObligationKind): StatementTotals => {
    const counted = lines.filter((line) => line.counted && line.kind === kind);
    return {
      amount: sum(counted.map((line) => line.amount)),
      settled: sum(counted.map((line) => line.settled)),
      released: sum(counted.map((line) => line.released)),
      stillOwed: sum(counted.map((line) => owedOn(line))),
      overdue: sum(
        counted
          .filter((line) => statementState(line, today) === 'overdue')
          .map((line) => owedOn(line)),
      ),
    };
  };
  return { firm: totalsOf('firm'), forecast: totalsOf('forecast') };
}

function owedOn({ amount, settled, released }: StatementLine): bigint {
  return stillOwed(amount, settled + released);
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}
