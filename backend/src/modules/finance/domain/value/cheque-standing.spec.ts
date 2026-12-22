import { CalendarDate } from './calendar-date.vo';
import {
  ChequeMove,
  ChequePlace,
  chequeStanding,
  ChequeState,
} from './cheque-standing';

const day = (date: string) => CalendarDate.fromString(date);

function move(
  place: ChequeMove['place'],
  entering: boolean,
  date: string,
  order: number,
): ChequeMove {
  return {
    place,
    entering,
    date: day(date),
    order,
    reference: `mv-${order}`,
  };
}

describe('chequeStanding (area 5, design §5.2)', () => {
  it.each<[ChequeState, [ChequePlace, boolean][]]>([
    ['in-hand', [['hand', true]]],
    [
      'passed-on',
      [
        ['hand', true],
        ['hand', false],
      ],
    ],
    [
      'in-collection',
      [
        ['hand', true],
        ['hand', false],
        ['collection', true],
      ],
    ],
    [
      'cashed',
      [
        ['hand', true],
        ['hand', false],
        ['collection', true],
        ['collection', false],
        ['bank', true],
      ],
    ],
    [
      'cashed',
      [
        ['hand', true],
        ['hand', false],
        ['collection', true],
        ['collection', false],
      ],
    ],
    [
      'bounced',
      [
        ['hand', true],
        ['hand', false],
        ['bounced', true],
      ],
    ],
    [
      'handed-back',
      [
        ['hand', true],
        ['hand', false],
        ['bounced', true],
        ['bounced', false],
      ],
    ],
  ])('is %s after its last move', (state, steps) => {
    const moves = steps.map(([place, entering], index) =>
      move(place, entering, '2026-12-01', index),
    );

    expect(chequeStanding(moves).state).toBe(state);
  });

  it('orders moves of one day by entry, whatever order they come in', () => {
    const moves = [
      move('collection', true, '2026-12-01', 3),
      move('hand', true, '2026-12-01', 1),
      move('hand', false, '2026-12-01', 2),
    ];

    expect(chequeStanding(moves).state).toBe('in-collection');
  });

  it('orders by date before entry: a move entered late but dated earlier is not the last', () => {
    const moves = [
      move('hand', true, '2026-12-01', 1),
      move('bounced', true, '2026-12-05', 2),
      move('hand', false, '2026-12-02', 9),
    ];

    expect(chequeStanding(moves).state).toBe('bounced');
  });

  it('keeps the bounce in force while the cheque is out again, and names the latest one', () => {
    const again = [
      move('hand', true, '2026-11-01', 1),
      move('hand', false, '2026-11-02', 2),
      move('bounced', true, '2026-11-03', 3),
      move('bounced', false, '2026-11-04', 4),
      move('collection', true, '2026-11-04', 5),
    ];
    const twice = [
      ...again,
      move('collection', false, '2026-11-05', 6),
      move('bounced', true, '2026-11-05', 7),
    ];

    expect(chequeStanding(again)).toEqual({
      state: 'in-collection',
      bounce: { reference: 'mv-3', on: day('2026-11-03') },
    });
    expect(chequeStanding(twice).bounce).toEqual({
      reference: 'mv-7',
      on: day('2026-11-05'),
    });
  });

  it('has no bounce in force once cashed', () => {
    const moves = [
      move('hand', true, '2026-11-01', 1),
      move('bounced', true, '2026-11-03', 2),
      move('bounced', false, '2026-11-04', 3),
      move('collection', true, '2026-11-04', 4),
      move('collection', false, '2026-11-05', 5),
      move('bank', true, '2026-11-05', 6),
    ];

    expect(chequeStanding(moves)).toEqual({ state: 'cashed', bounce: null });
  });

  it('is in collection again, its bounce back in force, when its money leaves the bank', () => {
    const moves = [
      move('hand', true, '2026-11-01', 1),
      move('bounced', true, '2026-11-03', 2),
      move('bounced', false, '2026-11-04', 3),
      move('bank', true, '2026-11-05', 4),
      move('bank', false, '2026-11-06', 5),
    ];

    expect(chequeStanding(moves)).toEqual({
      state: 'in-collection',
      bounce: { reference: 'mv-2', on: day('2026-11-03') },
    });
  });

  it('refuses a cheque without moves', () => {
    expect(() => chequeStanding([])).toThrow('no moves');
  });
});
