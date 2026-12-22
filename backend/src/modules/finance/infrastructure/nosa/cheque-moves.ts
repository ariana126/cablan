import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  ChequeMove,
  ChequePlace,
  ChequeStanding,
  chequeStanding,
  inMoveOrder,
} from '@finance/domain/value/cheque-standing';

import { ReceiptChequeMoveRow } from './receipts.sql';

/** The accounts a received cheque is moved through (area 5, design §2), as finance's own places. */
const PLACE_OF_ACCOUNT: ReadonlyMap<string, ChequePlace> = new Map([
  ['1/103/02/02', 'hand'],
  ['1/103/02/03', 'collection'], // sent to the bank
  ['1/103/02/05', 'collection'], // sent with the errand-runner
  ['1/103/02/04', 'bounced'],
  ['1/101/01/01', 'bank'],
]);

const MOVE_PREFIX = 'mv-';

/** One cheque record of Nosa's, with its moves in order of date, then of entry. */
interface ChequeRecord {
  readonly key: bigint;
  /** What a record entered again after a bounce shares with the first: customer, number and amount. */
  readonly identity: string;
  readonly moves: ChequeMove[];
}

/**
 * The moves of received cheques, by cheque key (area 5, design §5.2): a
 * cheque's own record's, plus those of every later record (a higher key) of
 * the same customer, number and amount whose first move is into the bounced
 * account — a cheque passed on that came back is entered again as a new
 * record. A move on an account that is no place of a cheque is left out and
 * reported to `onUnknownAccount`.
 */
export class ChequeMoves {
  private constructor(private readonly records: readonly ChequeRecord[]) {}

  static fromRows(
    rows: readonly ReceiptChequeMoveRow[],
    onUnknownAccount: (row: ReceiptChequeMoveRow) => void,
  ): ChequeMoves {
    const records = new Map<string, ChequeRecord>();
    for (const row of rows) {
      const place = PLACE_OF_ACCOUNT.get(row.account.trim());
      if (place === undefined) {
        onUnknownAccount(row);
        continue;
      }
      const record = records.get(row.chequeKey) ?? {
        key: BigInt(row.chequeKey),
        identity: JSON.stringify([
          (row.detailCode ?? '').trim(),
          (row.number ?? '').trim(),
          row.amount,
        ]),
        moves: [],
      };
      record.moves.push({
        place,
        entering: row.entering === 1,
        date: CalendarDate.fromString(row.date),
        order: Number(row.moveKey),
        reference: `${MOVE_PREFIX}${row.moveKey}`,
      });
      records.set(row.chequeKey, record);
    }
    return new ChequeMoves([...records.values()]);
  }

  /**
   * What became of a received cheque. It entered the hand in the voucher it
   * was read from, so should its moves not be found (a voucher deleted
   * between the two reads, say) that is all finance knows of it: in hand,
   * reported to `onMissing`, rather than no receipt at all.
   */
  standingOf(chequeKey: string, onMissing: () => void): ChequeStanding {
    const moves = this.of(chequeKey);
    if (moves.length > 0) return chequeStanding(moves);
    onMissing();
    return { state: 'in-hand', bounce: null };
  }

  /** `[]` for a cheque with none known. */
  of(chequeKey: string): readonly ChequeMove[] {
    const own = this.records.find((record) => record.key === BigInt(chequeKey));
    if (own === undefined) return [];
    const back = this.records.filter(
      (record) =>
        record.key > own.key &&
        record.identity === own.identity &&
        entersBounced(record),
    );
    return [...own.moves, ...back.flatMap((record) => record.moves)];
  }
}

function entersBounced(record: ChequeRecord): boolean {
  const [first] = inMoveOrder(record.moves);
  return first.place === 'bounced' && first.entering;
}
