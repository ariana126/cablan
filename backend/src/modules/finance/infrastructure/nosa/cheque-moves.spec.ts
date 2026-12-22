import { chequeStanding } from '@finance/domain/value/cheque-standing';

import { ChequeMoves } from './cheque-moves';
import { ReceiptChequeMoveRow } from './receipts.sql';

// Rows as the SQL answers them, written by hand: nothing here reaches Nosa.

const HAND = '1/103/02/02';
const COLLECTION = '1/103/02/03';
const ERRAND_RUNNER = '1/103/02/05';
const BOUNCED = '1/103/02/04';
const BANK = '1/101/01/01';

function row(
  chequeKey: string,
  moveKey: string,
  account: string,
  entering: 0 | 1,
  overrides: Partial<ReceiptChequeMoveRow> = {},
): ReceiptChequeMoveRow {
  return {
    chequeKey,
    moveKey,
    account,
    entering,
    detailCode: '02/1/002',
    number: '594227',
    amount: '800000000',
    date: '2026-12-01',
    ...overrides,
  };
}

function movesOf(
  rows: ReceiptChequeMoveRow[],
  onUnknownAccount: (row: ReceiptChequeMoveRow) => void = () => {},
) {
  return ChequeMoves.fromRows(rows, onUnknownAccount);
}

const PASSED_ON = [row('10', '100', HAND, 1), row('10', '101', HAND, 0)];

describe('ChequeMoves (area 5, design §2, §5.2)', () => {
  it.each([
    [HAND, 'in-hand'],
    [COLLECTION, 'in-collection'],
    [ERRAND_RUNNER, 'in-collection'],
    [BOUNCED, 'bounced'],
    [BANK, 'cashed'],
  ])('reads a cheque last entering %s as %s', (account, state) => {
    const sut = movesOf([row('10', '99', account, 1)]);

    expect(chequeStanding(sut.of('10')).state).toBe(state);
  });

  it('adds the later record a passed-on cheque that bounced was entered again as', () => {
    const sut = movesOf([
      ...PASSED_ON,
      row('55', '900', BOUNCED, 1, { date: '2026-12-20' }),
    ]);

    const standing = chequeStanding(sut.of('10'));

    expect([
      standing.state,
      standing.bounce?.reference,
      standing.bounce?.on.asString(),
    ]).toEqual(['bounced', 'mv-900', '2026-12-20']);
  });

  it.each([
    [
      'another customer’s',
      row('55', '900', BOUNCED, 1, { detailCode: '02/9' }),
    ],
    ['of another number', row('55', '900', BOUNCED, 1, { number: '1' })],
    ['of another amount', row('55', '900', BOUNCED, 1, { amount: '1' })],
    ['earlier', row('9', '900', BOUNCED, 1)],
    ['first entering the hand', row('55', '900', HAND, 1)],
  ])('leaves out a record %s', (_, other) => {
    const sut = movesOf([...PASSED_ON, other]);

    expect(chequeStanding(sut.of('10')).state).toBe('passed-on');
  });

  it('tells a later record’s first move by date and entry, not by the order the rows come in', () => {
    const sut = movesOf([
      ...PASSED_ON,
      row('55', '901', BOUNCED, 0, { date: '2026-12-20' }),
      row('55', '900', BOUNCED, 1, { date: '2026-12-20' }),
    ]);

    expect(chequeStanding(sut.of('10')).state).toBe('handed-back');
  });

  it('leaves out a move on an account that is no place of a cheque, reporting it', () => {
    const unknown = row('10', '102', '1/999/01/01', 1);
    const reported: ReceiptChequeMoveRow[] = [];

    const sut = movesOf([...PASSED_ON, unknown], (each) => reported.push(each));

    expect(chequeStanding(sut.of('10')).state).toBe('passed-on');
    expect(reported).toEqual([unknown]);
  });

  it('knows no move of a cheque without rows', () => {
    expect(movesOf([]).of('10')).toEqual([]);
  });

  it('reads a received cheque whose moves are not found as in hand, reporting it', () => {
    const missing = jest.fn();

    const standing = movesOf(PASSED_ON).standingOf('77', missing);

    expect(standing).toEqual({ state: 'in-hand', bounce: null });
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it('reads a cheque’s standing from its moves, reporting nothing', () => {
    const missing = jest.fn();

    const standing = movesOf(PASSED_ON).standingOf('10', missing);

    expect(standing).toEqual({ state: 'passed-on', bounce: null });
    expect(missing).not.toHaveBeenCalled();
  });
});
