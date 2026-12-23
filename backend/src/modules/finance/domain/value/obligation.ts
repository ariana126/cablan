import { Entity, Identity } from '@framework/domain';

import { CalendarDate } from './calendar-date.vo';
import { PaymentMethod } from './settlement-term';

/** `firm` from a prepayment term, owed at its due date (BRD §5.2); `forecast` from any other. */
export const OBLIGATION_KINDS = ['firm', 'forecast'] as const;
export type ObligationKind = (typeof OBLIGATION_KINDS)[number];

/** Counted in the totals (`active`), or taken out of them (`out`, «خارج از محاسبه»). */
export const OBLIGATION_STATES = ['active', 'out'] as const;
export type ObligationState = (typeof OBLIGATION_STATES)[number];

/** What took an obligation out of the totals (design §5.3). */
export const OBLIGATION_OUT_REASONS = [
  'terms-changed',
  'delivery-date-changed',
  'stepped-back',
  'voided',
  'closed',
  'converted',
  'conversion-undone',
  'return-undone',
] as const;
export type ObligationOutReason = (typeof OBLIGATION_OUT_REASONS)[number];

/** What a term gives an obligation when it is derived — kept as it was then. A forecast a return put back (area 7) stands beside a term, taking its place and methods. */
export interface DerivedObligation {
  /** The place of the term it came from, in the terms as they were then. */
  readonly termPosition: number;
  /** The term's title then: a later change of the terms never renames it. */
  readonly termTitle: string;
  readonly kind: ObligationKind;
  /** In Rial. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
  /** The conversion a firm obligation came from (area 3); `null` or absent otherwise. */
  readonly conversionId?: string | null;
  /** The return decision that put a forecast back (area 7); `null` or absent for a term's own. */
  readonly returnDecisionId?: string | null;
}

/** An obligation as the store holds it. */
export interface StoredObligation extends DerivedObligation {
  readonly id: string;
  readonly state: ObligationState;
  readonly outReason: ObligationOutReason | null;
  readonly outAt: Date | null;
  readonly outVersion: number | null;
}

/** What a derived obligation starts as. */
const ACTIVE = {
  state: 'active',
  outReason: null,
  outAt: null,
  outVersion: null,
} as const;

/**
 * Money the company counts on from a pro-forma (design §5.3), derived from
 * one of its terms when it was approved with complete terms — or from an
 * invoice's own terms (area 3b), always firm — Cablan's own record, a local
 * entity of the pro-forma's record (or the invoice's) with an identity given
 * when it is derived, stored, never recomputed from the terms (area 3 will
 * shrink forecasts by the user's choice). It keeps what the view shows of
 * it as it was derived. Never deleted, and never active again once out:
 * taken out of the totals, it stays with what took it out, when, and by
 * which write of the record (`outVersion`, the record's version that write
 * produced — the order of several taken out at one instant).
 */
export class Obligation extends Entity implements DerivedObligation {
  readonly termPosition: number;
  readonly termTitle: string;
  readonly kind: ObligationKind;
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
  readonly conversionId: string | null;
  readonly returnDecisionId: string | null;
  private currentState: ObligationState;
  private takenOutFor: ObligationOutReason | null;
  private takenOutAt: Date | null;
  private takenOutBy: number | null;

  private constructor(
    id: Identity,
    fields: DerivedObligation,
    out: Pick<StoredObligation, 'state' | 'outReason' | 'outAt' | 'outVersion'>,
  ) {
    super(id);
    this.termPosition = fields.termPosition;
    this.termTitle = fields.termTitle;
    this.kind = fields.kind;
    this.amount = fields.amount;
    this.dueDate = fields.dueDate;
    this.methods = [...fields.methods];
    this.conversionId = fields.conversionId ?? null;
    this.returnDecisionId = fields.returnDecisionId ?? null;
    this.currentState = out.state;
    this.takenOutFor = out.outReason;
    this.takenOutAt = out.outAt;
    this.takenOutBy = out.outVersion;
  }

  /** A new active obligation, with an identity of its own. */
  static derived(fields: DerivedObligation): Obligation {
    return new Obligation(Identity.new(), fields, ACTIVE);
  }

  static fromPersistence(stored: StoredObligation): Obligation {
    const out = stored.state === 'out';
    if (
      out !==
      (stored.outReason !== null &&
        stored.outAt !== null &&
        stored.outVersion !== null)
    ) {
      throw new Error(
        `Obligation ${stored.id} is ${stored.state} with ${out ? 'nothing' : 'something'} having taken it out`,
      );
    }
    return new Obligation(Identity.fromString(stored.id), stored, stored);
  }

  get state(): ObligationState {
    return this.currentState;
  }

  get outReason(): ObligationOutReason | null {
    return this.takenOutFor;
  }

  get outAt(): Date | null {
    return this.takenOutAt;
  }

  get outVersion(): number | null {
    return this.takenOutBy;
  }

  isActive(): boolean {
    return this.currentState === 'active';
  }

  /** Out of the totals for good, by the write producing `version`. */
  takeOut(reason: ObligationOutReason, at: Date, version: number): void {
    if (!this.isActive()) {
      throw new Error(
        `Obligation ${this.id.asString()} is already out (${this.takenOutFor})`,
      );
    }
    this.currentState = 'out';
    this.takenOutFor = reason;
    this.takenOutAt = at;
    this.takenOutBy = version;
  }

  /** The same term and amount owed on another day: a new obligation. */
  redatedTo(dueDate: CalendarDate): Obligation {
    return Obligation.derived({ ...this.derivedFields(), dueDate });
  }

  /** The same term owing `amount` on `dueDate`: a new obligation (a conversion's remainder, an undo's return). */
  replacedBy(amount: bigint, dueDate: CalendarDate): Obligation {
    return Obligation.derived({ ...this.derivedFields(), amount, dueDate });
  }

  /** A firm obligation a conversion made, not a term's own. */
  isFromConversion(): boolean {
    return this.conversionId !== null;
  }

  /** A forecast a sales return put back (area 7), not its term's own. */
  isReturned(): boolean {
    return this.returnDecisionId !== null;
  }

  private derivedFields(): DerivedObligation {
    return {
      termPosition: this.termPosition,
      termTitle: this.termTitle,
      kind: this.kind,
      amount: this.amount,
      dueDate: this.dueDate,
      methods: this.methods,
      conversionId: this.conversionId,
      returnDecisionId: this.returnDecisionId,
    };
  }
}

/**
 * How a pro-forma's obligations are read (area 3's HTTP contract, replacing
 * area 2's): the active ones first — firm before forecast: the terms' own
 * firm ones in term order, then those from invoices by conversion order
 * (`conversionOrder`, the conversions' ids as made) then term order; the
 * forecasts in term order, then those returns put back (area 7) — then those taken out, the most recently taken
 * out first, then in the same order. Ties keep the order they were made in.
 */
export function obligationsInReadingOrder(
  obligations: readonly Obligation[],
  conversionOrder: readonly string[] = [],
): Obligation[] {
  const rank = (each: Obligation): number => {
    if (each.kind === 'forecast') return each.isReturned() ? 3 : 2;
    return each.isFromConversion() ? 1 : 0;
  };
  const conversionAt = (each: Obligation): number =>
    each.conversionId === null
      ? -1
      : conversionOrder.indexOf(each.conversionId);
  const byKind = (left: Obligation, right: Obligation): number =>
    rank(left) - rank(right) ||
    conversionAt(left) - conversionAt(right) ||
    left.termPosition - right.termPosition;
  const active = obligations.filter((each) => each.state === 'active');
  const out = obligations.filter((each) => each.state === 'out');
  return [
    ...active.toSorted(byKind),
    ...out.toSorted(
      (left, right) =>
        (right.outVersion ?? 0) - (left.outVersion ?? 0) || byKind(left, right),
    ),
  ];
}

/** What a forecast a sales return put back is called (area 7), kept like a term's title. */
export function returnedForecastTitle(returnNumber: string): string {
  return `پیش‌بینی مرجوعی ${returnNumber}`;
}

/**
 * How an obligation is named on a customer's account, in its refusals and in
 * the audit log (area 4's contract, "Obligation title"): its term's title,
 * plus « فاکتور <number>» when it came from an invoice whose number the
 * sales data gives now — «پیش‌پرداخت», «قسط 1 فاکتور 10347».
 */
export function obligationTitle(
  termTitle: string,
  invoiceNumber: string | null,
): string {
  return invoiceNumber === null
    ? termTitle
    : `${termTitle} فاکتور ${invoiceNumber}`;
}

/**
 * How an invoice's own obligation is named outside its invoice's page (area
 * 3b): «قسط 1 فاکتور 10800», with the invoice's reference in place of its
 * number (`null`) once the sales data no longer holds it.
 */
export function invoiceObligationTitle(
  termTitle: string,
  invoice: { readonly reference: string; readonly number: string | null },
): string {
  return obligationTitle(termTitle, invoice.number ?? invoice.reference);
}
