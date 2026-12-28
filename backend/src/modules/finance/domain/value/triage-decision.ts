import { Entity, Identity } from '@framework/domain';

import { AccountActor } from './account-settlement';

/** What the treasurer decides a receipt is for: sales («تخصیص به فروش»), or nothing of sales' («کنار گذاشتن»). */
export const TRIAGE_DECISION_KINDS = ['to-sales', 'set-aside'] as const;
export type TriageDecisionKind = (typeof TRIAGE_DECISION_KINDS)[number];

/** Where a receipt stands: its latest decision's kind, or `pending` («منتظر تصمیم») while it has none. */
export const RECEIPT_STATES = ['pending', ...TRIAGE_DECISION_KINDS] as const;
export type ReceiptState = (typeof RECEIPT_STATES)[number];

export interface StoredTriageDecision {
  readonly id: string;
  readonly receiptReference: string;
  readonly kind: TriageDecisionKind;
  readonly by: AccountActor;
  readonly at: Date;
  /** `null` only for a receipt allocated to sales from pending. */
  readonly reason: string | null;
  /** The account's version the write produced. */
  readonly version: number;
}

/** A decision as everything outside its account reads it: a frozen copy. */
export type TriageDecisionView = StoredTriageDecision;

/**
 * One decision on what a receipt is for (receipt triage, «دریافت پرداخت») — a
 * local entity of the customer's account. Never changed or deleted: another
 * decision on the same receipt follows it.
 */
export class TriageDecision extends Entity {
  private constructor(
    id: Identity,
    private readonly fields: Omit<StoredTriageDecision, 'id'>,
  ) {
    super(id);
  }

  /** A new decision, with an identity of its own. */
  static made(fields: Omit<StoredTriageDecision, 'id'>): TriageDecision {
    return new TriageDecision(Identity.new(), fields);
  }

  static fromPersistence({
    id,
    ...fields
  }: StoredTriageDecision): TriageDecision {
    return new TriageDecision(Identity.fromString(id), fields);
  }

  get receiptReference(): string {
    return this.fields.receiptReference;
  }

  get kind(): TriageDecisionKind {
    return this.fields.kind;
  }

  /** A frozen copy, for reading outside the account. */
  view(): TriageDecisionView {
    const { receiptReference, kind, by, at, reason, version } = this.fields;
    return Object.freeze({
      id: this.id.asString(),
      receiptReference,
      kind,
      by,
      at,
      reason,
      version,
    });
  }
}
