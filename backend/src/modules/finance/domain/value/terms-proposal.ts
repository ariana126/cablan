import { DeliverySchedule } from './delivery-schedule';
import {
  DueBasis,
  PaymentMethod,
  SettlementTerm,
  TermAmount,
} from './settlement-term';
import { SettlementTerms } from './settlement-terms';
import {
  percentSum,
  sumWithoutRemainder,
  termAmountsAgainst,
} from './term-amounts';

/** A term offered for an add-on: a term's fields, those the user still has to fill in `null`. */
export interface ProposedTerm {
  readonly prepayment: boolean;
  readonly amount: TermAmount;
  readonly methods: readonly PaymentMethod[];
  readonly due: {
    readonly basis: DueBasis;
    /** Always left to the user. */
    readonly date: null;
    readonly days: number | null;
    /** `null` too when the add-on's schedule has no such delivery. */
    readonly deliveryNumber: number | null;
  };
}

/**
 * The terms offered for an add-on (design §5.5), from its original's:
 * percentages and the remainder as they are, fixed amounts scaled by the
 * two final amounts and rounded down (never below 1 Rial, a term's least).
 * The last term becomes the remainder when there is none, unless the terms
 * are percentages of the whole — so the total is always exact. `null` when
 * the original's terms no longer fit its own final amount: scaled, they
 * would not fit the add-on's either.
 */
export function proposeAddOnTerms(
  original: { readonly terms: SettlementTerms; readonly finalAmount: bigint },
  addOn: {
    readonly finalAmount: bigint;
    readonly deliveries: DeliverySchedule;
  },
): ProposedTerm[] | null {
  const terms = original.terms.list();
  const entered = terms.map((term) => term.amount);
  if (!fits(entered, original.finalAmount)) return null;
  const lastTakesTheRest = !isExact(entered);
  return terms.map((term, index) => ({
    prepayment: term.prepayment,
    amount:
      lastTakesTheRest && index === terms.length - 1
        ? { kind: 'remainder' }
        : scaled(term.amount, original.finalAmount, addOn.finalAmount),
    methods: term.methods,
    due: proposedDue(term, addOn.deliveries),
  }));
}

/** They come to no more than `finalAmount`, a remainder above 0. */
function fits(amounts: readonly TermAmount[], finalAmount: bigint): boolean {
  const resolved = termAmountsAgainst(finalAmount, amounts);
  const rest = finalAmount - sumWithoutRemainder(resolved, amounts);
  if (finalAmount <= 0n) return false;
  return amounts.some((amount) => amount.kind === 'remainder')
    ? rest > 0n
    : rest >= 0n;
}

/** Whatever the final amount, they add up to it. */
function isExact(amounts: readonly TermAmount[]): boolean {
  return (
    amounts.some((amount) => amount.kind === 'remainder') ||
    (amounts.every((amount) => amount.kind === 'percentage') &&
      percentSum(amounts) === 100)
  );
}

function scaled(amount: TermAmount, from: bigint, to: bigint): TermAmount {
  if (amount.kind !== 'fixed') return amount;
  const rials = (amount.rials * to) / from;
  return { kind: 'fixed', rials: rials > 0n ? rials : 1n };
}

function proposedDue(
  term: SettlementTerm,
  deliveries: DeliverySchedule,
): ProposedTerm['due'] {
  const { due } = term;
  const number = term.deliveryNumber();
  return {
    basis: due.basis,
    date: null,
    days: due.basis === 'date' ? null : due.days,
    deliveryNumber:
      number !== null && deliveries.deliveryNumbered(number) !== null
        ? number
        : null,
  };
}
