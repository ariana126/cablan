import { CalendarDate } from './calendar-date.vo';
import { OwingObligation, proposeReturn, ReturnSplit } from './return-split';

const EARLIER = '2027-01-21'; // 1405/11/01
const LATER = '2027-02-20'; // 1405/12/01

function owing(
  id: string,
  stillOwed: bigint,
  dueDate = EARLIER,
): OwingObligation {
  return {
    id,
    title: `قسط ${id}`,
    dueDate: CalendarDate.fromString(dueDate),
    stillOwed,
  };
}

/** Each row as its obligation and what the return takes off it. */
function taken({ rows }: ReturnSplit): [string, bigint][] {
  return rows.map(({ obligation, amount }) => [obligation.id, amount]);
}

describe('proposeReturn', () => {
  it('reduces all the invoice still owes and turns the rest into credit', () => {
    const first = owing('1', 7_000_000n, EARLIER);
    const second = owing('2', 7_000_000n, LATER);

    expect(proposeReturn(20_000_000n, [first, second])).toEqual({
      reduction: 14_000_000n,
      credit: 6_000_000n,
      rows: [
        { obligation: second, amount: 7_000_000n },
        { obligation: first, amount: 7_000_000n },
      ],
    });
  });

  it('takes from the latest due obligation first, listing the others at 0', () => {
    const split = proposeReturn(5_000_000n, [
      owing('1', 7_000_000n, EARLIER),
      owing('2', 7_000_000n, LATER),
    ]);

    expect(split).toMatchObject({ reduction: 5_000_000n, credit: 0n });
    expect(taken(split)).toEqual([
      ['2', 5_000_000n],
      ['1', 0n],
    ]);
  });

  it('goes on to the next one with what the latest cannot take', () => {
    const split = proposeReturn(9_000_000n, [
      owing('2', 7_000_000n, LATER),
      owing('1', 7_000_000n, EARLIER),
    ]);

    expect(taken(split)).toEqual([
      ['2', 7_000_000n],
      ['1', 2_000_000n],
    ]);
  });

  it('takes from the last given first when two are due the same day', () => {
    const split = proposeReturn(5_000_000n, [
      owing('1', 7_000_000n),
      owing('2', 7_000_000n),
    ]);

    expect(taken(split)).toEqual([
      ['2', 5_000_000n],
      ['1', 0n],
    ]);
  });

  it('is all credit when the invoice owes nothing', () => {
    expect(proposeReturn(20_000_000n, [])).toEqual({
      reduction: 0n,
      credit: 20_000_000n,
      rows: [],
    });
  });

  it('gives no row to an obligation already paid', () => {
    const split = proposeReturn(20_000_000n, [
      owing('1', 7_000_000n, EARLIER),
      owing('2', 0n, LATER),
    ]);

    expect(taken(split)).toEqual([['1', 7_000_000n]]);
  });

  it('leaves no credit when the invoice owes exactly the return', () => {
    expect(
      proposeReturn(14_000_000n, [
        owing('1', 7_000_000n, EARLIER),
        owing('2', 7_000_000n, LATER),
      ]),
    ).toMatchObject({ reduction: 14_000_000n, credit: 0n });
  });
});
