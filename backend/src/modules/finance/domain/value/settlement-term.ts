import { CalendarDate } from './calendar-date.vo';

/** How a customer may pay a term (design T2), in the order they are shown. */
export const PAYMENT_METHODS = ['cash', 'cheque', 'credit', 'goods'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** How a term's amount is given (design T2). */
export const AMOUNT_KINDS = ['fixed', 'percentage', 'remainder'] as const;
export type AmountKind = (typeof AMOUNT_KINDS)[number];

/** What a term's due date follows (design T2). */
export const DUE_BASES = [
  'date',
  'after-approval',
  'after-delivery',
  'after-invoice',
] as const;
export type DueBasis = (typeof DUE_BASES)[number];

/**
 * A term's amount: a whole number of Rials, a whole percentage of the final
 * amount (rounded down to a Rial), or the remainder of the final amount.
 */
export type TermAmount =
  | { readonly kind: 'fixed'; readonly rials: bigint }
  | { readonly kind: 'percentage'; readonly percent: number }
  | { readonly kind: 'remainder' };

/**
 * When a term falls due: on a fixed date, or N calendar days after the
 * approval, after a delivery of the schedule, or after that delivery's
 * invoice (dated from the delivery until area 3 brings invoices, design T6).
 */
export type TermDue =
  | { readonly basis: 'date'; readonly date: CalendarDate }
  | { readonly basis: 'after-approval'; readonly days: number }
  | {
      readonly basis: 'after-delivery' | 'after-invoice';
      readonly days: number;
      readonly deliveryNumber: number;
    };

export interface SettlementTermFields {
  readonly prepayment: boolean;
  readonly amount: TermAmount;
  readonly methods: readonly PaymentMethod[];
  readonly due: TermDue;
}

/**
 * One term of a pro-forma's settlement, for the whole pro-forma (design T1,
 * T2): its amount, whether it is a prepayment, the agreed payment methods
 * (one or more, held in `PAYMENT_METHODS` order) and its due basis. What it
 * resolves to depends on the pro-forma — see `SettlementTerms`.
 *
 * Its factory refuses what the HTTP contract's validation already refuses
 * (a plain `Error`, a 500 if it ever got this far): a Rial amount not above
 * 0, a percentage not a whole 1–100, no method or one twice, days not a
 * whole number ≥ 0, a delivery number not a positive whole number. Not a
 * framework `ValueObject`: its structural equality cannot read a `bigint`.
 */
export class SettlementTerm {
  private constructor(
    readonly prepayment: boolean,
    readonly amount: TermAmount,
    readonly methods: readonly PaymentMethod[],
    readonly due: TermDue,
  ) {}

  static of(fields: SettlementTermFields): SettlementTerm {
    assertTermAmount(fields.amount);
    assertDue(fields.due);
    return new SettlementTerm(
      fields.prepayment,
      fields.amount,
      orderedMethods(fields.methods),
      fields.due,
    );
  }

  /** The delivery the term's due date follows; `null` for a date or after-approval term. */
  deliveryNumber(): number | null {
    return this.due.basis === 'after-delivery' ||
      this.due.basis === 'after-invoice'
      ? this.due.deliveryNumber
      : null;
  }

  isRemainder(): boolean {
    return this.amount.kind === 'remainder';
  }
}

/** «قسط <n>», the nth instalment's title (1-based). */
export function instalmentTitle(place: number): string {
  return `قسط ${place}`;
}

/** Refuses a Rial amount not above 0 and a percentage not a whole 1–100 (a plain `Error`). */
export function assertTermAmount(amount: TermAmount): void {
  if (amount.kind === 'fixed' && amount.rials <= 0n) {
    throw new Error(`A term's amount is above 0 Rials, not ${amount.rials}`);
  }
  if (
    amount.kind === 'percentage' &&
    !(
      Number.isInteger(amount.percent) &&
      amount.percent >= 1 &&
      amount.percent <= 100
    )
  ) {
    throw new Error(
      `A term's percentage is a whole 1–100, not ${amount.percent}`,
    );
  }
}

/** Refuses days not a whole number ≥ 0 (a plain `Error`). */
export function assertDueDays(days: number): void {
  if (!(Number.isInteger(days) && days >= 0)) {
    throw new Error(`A term's days are a whole number ≥ 0, not ${days}`);
  }
}

function assertDue(due: TermDue): void {
  if (due.basis === 'date') return;
  assertDueDays(due.days);
  if (
    due.basis !== 'after-approval' &&
    !(Number.isInteger(due.deliveryNumber) && due.deliveryNumber > 0)
  ) {
    throw new Error(
      `A delivery number is a positive whole number, not ${due.deliveryNumber}`,
    );
  }
}

/** The methods in `PAYMENT_METHODS` order; none, or one twice, is refused (a plain `Error`). */
export function orderedMethods(
  methods: readonly PaymentMethod[],
): PaymentMethod[] {
  if (methods.length === 0) {
    throw new Error('A term has at least one payment method');
  }
  if (new Set(methods).size !== methods.length) {
    throw new Error(
      `A term lists a payment method twice: ${methods.join(',')}`,
    );
  }
  return PAYMENT_METHODS.filter((method) => methods.includes(method));
}
