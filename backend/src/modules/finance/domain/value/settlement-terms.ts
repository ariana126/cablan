import { SettlementDeliveryNotFound } from '../exceptions/settlement-delivery-not-found.exception';
import { SettlementDueDateBeforeProforma } from '../exceptions/settlement-due-date-before-proforma.exception';
import { SettlementPrepaymentDueBasis } from '../exceptions/settlement-prepayment-due-basis.exception';
import { SettlementRemainderZero } from '../exceptions/settlement-remainder-zero.exception';
import { SettlementTermsExceedFinalAmount } from '../exceptions/settlement-terms-exceed-final-amount.exception';
import { SettlementTermsMultipleRemainders } from '../exceptions/settlement-terms-multiple-remainders.exception';
import { CalendarDate } from './calendar-date.vo';
import { DeliverySchedule } from './delivery-schedule';
import { ProformaSummary } from './proforma-summary';
import { SettlementTerm } from './settlement-term';

const PREPAYMENT_TITLE = 'پیش‌پرداخت';
const INSTALLMENT_TITLE = 'قسط';

/** A term as it stands against the pro-forma now. */
export interface ResolvedTerm {
  readonly term: SettlementTerm;
  readonly title: string;
  /** In Rial; a remainder may come out ≤ 0 once the final amount fell. */
  readonly resolvedAmount: bigint;
  /** `null` while it cannot be computed: no approval date yet, or its delivery undated. */
  readonly dueOn: CalendarDate | null;
}

/** The terms against the final amount now (design §5.1, §5.4) — never stored. */
export interface ResolvedSettlement {
  /** In the user's order. */
  readonly terms: readonly ResolvedTerm[];
  readonly total: bigint;
  readonly finalAmount: bigint;
  /**
   * They add up to exactly the final amount, every amount is above 0, and
   * every delivery- or invoice-based term's delivery has a date (design T4).
   */
  readonly complete: boolean;
}

/**
 * A pro-forma's settlement terms, for the whole pro-forma (design T1): an
 * ordered list of at least one term, the user's order. Each term's title
 * follows from that order: the prepayments «پیش‌پرداخت» (numbered only when
 * several), the others «قسط 1», «قسط 2», …
 *
 * What the terms come to is never stored: `resolve` measures them against
 * the final amount the sales data reads now (D4).
 */
export class SettlementTerms {
  private constructor(private readonly terms: readonly SettlementTerm[]) {}

  static of(terms: readonly SettlementTerm[]): SettlementTerms {
    if (terms.length === 0) {
      throw new Error('Settlement terms have at least one term');
    }
    return new SettlementTerms([...terms]);
  }

  /** In the user's order. */
  list(): readonly SettlementTerm[] {
    return [...this.terms];
  }

  titles(): string[] {
    const prepayments = this.terms.filter((term) => term.prepayment).length;
    let prepayment = 0;
    let installment = 0;
    return this.terms.map((term) => {
      if (term.prepayment) {
        prepayment += 1;
        return prepayments > 1
          ? `${PREPAYMENT_TITLE} ${prepayment}`
          : PREPAYMENT_TITLE;
      }
      installment += 1;
      return `${INSTALLMENT_TITLE} ${installment}`;
    });
  }

  /** The deliveries the terms name, each once, in the terms' order. */
  deliveryNumbers(): number[] {
    return [
      ...new Set(
        this.terms
          .map((term) => term.deliveryNumber())
          .filter((number) => number !== null),
      ),
    ];
  }

  /** The titles of the terms naming this delivery, in order. */
  titlesUsing(deliveryNumber: number): string[] {
    const titles = this.titles();
    return this.terms
      .map((term, index) => ({ term, title: titles[index] }))
      .filter(({ term }) => term.deliveryNumber() === deliveryNumber)
      .map(({ title }) => title);
  }

  /**
   * The terms against `finalAmount`: a percentage is ⌊final × p / 100⌋ —
   * except that, with no remainder term and the percentages reaching 100,
   * the last percentage term takes the rounding difference so the total is
   * exact; the remainder is the final amount less every other term. Due
   * dates follow `approvalDate` and the schedule's dates.
   */
  resolve(
    finalAmount: bigint,
    approvalDate: CalendarDate | null,
    deliveries: DeliverySchedule,
  ): ResolvedSettlement {
    const amounts = this.amountsAgainst(finalAmount);
    const titles = this.titles();
    const terms = this.terms.map((term, index) => ({
      term,
      title: titles[index],
      resolvedAmount: amounts[index],
      dueOn: termDueOn(term, approvalDate, deliveries),
    }));
    const total = sum(amounts);
    const complete =
      total === finalAmount &&
      amounts.every((amount) => amount > 0n) &&
      this.terms.every((term) => {
        const number = term.deliveryNumber();
        return (
          number === null ||
          (deliveries.deliveryNumbered(number)?.date ?? null) !== null
        );
      });
    return { terms, total, finalAmount, complete };
  }

  /**
   * Refuses, in the contract's order: more than one remainder; a prepayment
   * due after a delivery or an invoice (T7); a fixed due date before the
   * pro-forma's date; a term naming a delivery the schedule lacks; terms
   * adding up to more than the final amount; a remainder coming to nothing.
   * Terms adding up to less are accepted — saved, incomplete (T4).
   */
  assertAcceptable(
    proforma: Pick<ProformaSummary, 'date' | 'finalAmount'>,
    deliveries: DeliverySchedule,
    reference: string,
  ): void {
    if (this.terms.filter((term) => term.isRemainder()).length > 1) {
      throw new SettlementTermsMultipleRemainders(reference);
    }
    if (
      this.terms.some(
        (term) => term.prepayment && term.deliveryNumber() !== null,
      )
    ) {
      throw new SettlementPrepaymentDueBasis(reference);
    }
    if (
      this.terms.some(
        (term) =>
          term.due.basis === 'date' && term.due.date.isBefore(proforma.date),
      )
    ) {
      throw new SettlementDueDateBeforeProforma(reference);
    }
    const missing = this.deliveryNumbers().find(
      (number) => deliveries.deliveryNumbered(number) === null,
    );
    if (missing !== undefined) {
      throw new SettlementDeliveryNotFound(reference, missing);
    }
    const amounts = this.amountsAgainst(proforma.finalAmount);
    const others = sum(
      amounts.filter((_amount, index) => !this.terms[index].isRemainder()),
    );
    if (others > proforma.finalAmount) {
      throw new SettlementTermsExceedFinalAmount(reference);
    }
    if (
      this.terms.some((term) => term.isRemainder()) &&
      (others === proforma.finalAmount || this.percentSum() >= 100)
    ) {
      throw new SettlementRemainderZero(reference);
    }
  }

  /** The percentages' whole numbers added up; 0 without any. */
  private percentSum(): number {
    return this.terms.reduce(
      (total, term) =>
        total + (term.amount.kind === 'percentage' ? term.amount.percent : 0),
      0,
    );
  }

  private amountsAgainst(finalAmount: bigint): bigint[] {
    const amounts = this.terms.map((term) => {
      if (term.amount.kind === 'fixed') return term.amount.rials;
      if (term.amount.kind === 'percentage') {
        return (finalAmount * BigInt(term.amount.percent)) / 100n;
      }
      return 0n;
    });
    const percentages = this.terms
      .map((term, index) => ({ term, index }))
      .filter(({ term }) => term.amount.kind === 'percentage');
    const remainder = this.terms.findIndex((term) => term.isRemainder());
    if (remainder === -1 && this.percentSum() === 100) {
      const last = percentages.at(-1)!.index;
      amounts[last] =
        finalAmount -
        sum(
          percentages
            .filter(({ index }) => index !== last)
            .map(({ index }) => amounts[index]),
        );
    }
    if (remainder !== -1) {
      amounts[remainder] =
        finalAmount -
        sum(amounts.filter((_amount, index) => index !== remainder));
    }
    return amounts;
  }
}

/** What resolving a pro-forma's terms reads of its record. */
export interface SettlementStanding {
  /** `null` while no terms were ever saved. */
  readonly terms: SettlementTerms | null;
  readonly approvalDate: CalendarDate | null;
  readonly deliveries: DeliverySchedule;
}

/** A record's terms against `finalAmount` now; `null` while there are none. */
export function resolveSettlement(
  standing: SettlementStanding,
  finalAmount: bigint,
): ResolvedSettlement | null {
  return (
    standing.terms?.resolve(
      finalAmount,
      standing.approvalDate,
      standing.deliveries,
    ) ?? null
  );
}

/**
 * When `term` falls due, from the approval date and the schedule's dates;
 * `null` while that cannot be computed (no approval date yet, its delivery
 * undated or not in the schedule).
 */
export function termDueOn(
  term: SettlementTerm,
  approvalDate: CalendarDate | null,
  deliveries: DeliverySchedule,
): CalendarDate | null {
  const due = term.due;
  if (due.basis === 'date') return due.date;
  if (due.basis === 'after-approval') {
    return approvalDate?.plusDays(due.days) ?? null;
  }
  return (
    deliveries.deliveryNumbered(due.deliveryNumber)?.date?.plusDays(due.days) ??
    null
  );
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}
