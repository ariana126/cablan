import { CalendarDate } from './calendar-date.vo';

/** What became of a received cheque (area 5, design §5.2). */
export const CHEQUE_STATES = [
  'in-hand',
  'passed-on',
  'in-collection',
  'cashed',
  'bounced',
  'handed-back',
] as const;
export type ChequeState = (typeof CHEQUE_STATES)[number];

/** Where a cheque, or its money, is held in the books. */
export type ChequePlace = 'hand' | 'collection' | 'bounced' | 'bank';

/** A cheque entering a place, or leaving it. */
export interface ChequeMove {
  readonly place: ChequePlace;
  readonly entering: boolean;
  readonly date: CalendarDate;
  /** The order of entry; breaks ties within a date. */
  readonly order: number;
  /** The source's key for the move, opaque. */
  readonly reference: string;
}

/** One return of a cheque unpaid: the move that recorded it (opaque) and its day. */
export interface ChequeBounce {
  readonly reference: string;
  readonly on: CalendarDate;
}

/** A cheque's state now, and the bounce in force (`null` for none). */
export interface ChequeStanding {
  readonly state: ChequeState;
  readonly bounce: ChequeBounce | null;
}

const ENTERED: Readonly<Record<ChequePlace, ChequeState>> = {
  hand: 'in-hand',
  collection: 'in-collection',
  bounced: 'bounced',
  bank: 'cashed',
};

const LEFT: Readonly<Record<ChequePlace, ChequeState>> = {
  hand: 'passed-on',
  // Its money was paid in somewhere other than the bank account.
  collection: 'cashed',
  bounced: 'handed-back',
  // Not in the design's table: the money it was cashed for went out again,
  // so it is not cashed any more, and a bounce before is in force again.
  bank: 'in-collection',
};

/** `moves` in order of date, then of entry. */
export function inMoveOrder(moves: readonly ChequeMove[]): ChequeMove[] {
  return moves.toSorted((left, right) => {
    if (left.date.isBefore(right.date)) return -1;
    if (left.date.isAfter(right.date)) return 1;
    return left.order - right.order;
  });
}

/**
 * Where a cheque stands after `moves` (design §5.2), given in any order: its
 * last move decides its state; the bounce in force is its latest move into
 * the bounced account, unless it is cashed — so a bounced cheque sent out
 * again still counts as bounced until the money arrives. A received cheque
 * has moved at least once: none is a plain `Error`.
 */
export function chequeStanding(moves: readonly ChequeMove[]): ChequeStanding {
  const ordered = inMoveOrder(moves);
  const last = ordered.at(-1);
  if (last === undefined) {
    throw new Error('A received cheque with no moves has no standing');
  }
  const state = (last.entering ? ENTERED : LEFT)[last.place];
  const bounce = ordered.findLast(
    (move) => move.place === 'bounced' && move.entering,
  );
  return {
    state,
    bounce:
      state === 'cashed' || bounce === undefined
        ? null
        : { reference: bounce.reference, on: bounce.date },
  };
}
