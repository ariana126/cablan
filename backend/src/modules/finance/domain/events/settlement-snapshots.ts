import type {
  AmountKind,
  DueBasis,
  PaymentMethod,
} from '../value/settlement-term';

/**
 * A term as an event carries it — plain data, as entered: `amount` the fixed
 * Rials or the percentage as decimal text (`null` for the remainder), dates
 * ISO `YYYY-MM-DD`, fields its basis does not use `null`.
 */
export interface SettlementTermSnapshot {
  readonly title: string;
  readonly prepayment: boolean;
  readonly amountKind: AmountKind;
  readonly amount: string | null;
  readonly methods: readonly PaymentMethod[];
  readonly dueBasis: DueBasis;
  readonly dueDate: string | null;
  readonly dueDays: number | null;
  readonly deliveryNumber: number | null;
}

/** A delivery as an event carries it: its date ISO, or `null` while «نامشخص». */
export interface DeliverySnapshot {
  readonly number: number;
  readonly date: string | null;
  readonly note: string | null;
}

export type {
  AmountKind,
  DueBasis,
  PaymentMethod,
} from '../value/settlement-term';
