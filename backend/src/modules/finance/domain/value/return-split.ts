import { CalendarDate } from './calendar-date.vo';

/** An active obligation of the returned invoice, and what it still owes. */
export interface OwingObligation {
  readonly id: string;
  readonly title: string;
  readonly dueDate: CalendarDate;
  /** In Rial. */
  readonly stillOwed: bigint;
}

/** What a return does, before anybody decides it (area 7, design §5.3), in Rial. */
export interface ReturnSplit {
  /** What it takes off the invoice's obligations: all it can. */
  readonly reduction: bigint;
  /** The rest, to the customer's credit. */
  readonly credit: bigint;
  /** Every obligation still owing, in the order it gives way, 0 where nothing is taken; together `reduction`. */
  readonly rows: readonly {
    readonly obligation: OwingObligation;
    readonly amount: bigint;
  }[];
}

/**
 * The proposal for a return of `amount` (design §5.3, T4): unpaid
 * obligations first — all of them together still owe W, so min(amount, W)
 * comes off them — and credit for the rest. The latest due date gives way
 * first; of two due the same day, the one given last.
 */
export function proposeReturn(
  amount: bigint,
  owing: readonly OwingObligation[],
): ReturnSplit {
  const latestFirst = owing
    .toReversed()
    .toSorted((left, right) =>
      right.dueDate.asString().localeCompare(left.dueDate.asString(), 'en'),
    );
  const rows: { obligation: OwingObligation; amount: bigint }[] = [];
  let left = amount;
  for (const obligation of latestFirst) {
    if (obligation.stillOwed <= 0n) continue;
    const taken = smallerOf(obligation.stillOwed, left);
    rows.push({ obligation, amount: taken });
    left -= taken;
  }
  return { reduction: amount - left, credit: left, rows };
}

/** The smaller of two amounts (`Math.min` takes no `bigint`). */
function smallerOf(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
}
