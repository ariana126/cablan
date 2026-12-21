import { Entity, Identity } from '@framework/domain';

import { CountedSettlement, SettledObligationRef } from './account-amounts';
import { ProformaActor } from './proforma-move';

/** Who acted on a customer's account: the user's id and their name as it stood then. */
export type AccountActor = ProformaActor;

/**
 * What moves money on a customer's account (design §5.3): a receipt's
 * amount to an obligation (`allocation`), a receipt's surplus to the
 * customer's credit (`credit-move`), or credit to an obligation
 * (`credit-spend`).
 */
export const ACCOUNT_SETTLEMENT_KINDS = [
  'allocation',
  'credit-move',
  'credit-spend',
] as const;
export type AccountSettlementKind = (typeof ACCOUNT_SETTLEMENT_KINDS)[number];

/** Who undid a settlement, when, why, and by which write of the account. */
export interface SettlementUndo {
  readonly by: AccountActor;
  readonly at: Date;
  readonly reason: string;
  /** The account's version the undo produced. */
  readonly version: number;
}

/** What a settlement records when it is made. */
export interface AccountSettlementFields {
  readonly kind: AccountSettlementKind;
  /** An allocation's and a move to credit's; `null` for a credit spend. */
  readonly receiptReference: string | null;
  /** An allocation's and a credit spend's; `null` for a move to credit. */
  readonly obligation: SettledObligationRef | null;
  /** In Rial, above 0. */
  readonly amount: bigint;
  readonly by: AccountActor;
  readonly at: Date;
  /** The account's version the write making it produced. */
  readonly version: number;
}

export interface StoredAccountSettlement extends AccountSettlementFields {
  readonly id: string;
  readonly undo: SettlementUndo | null;
}

/**
 * One settlement of a customer's account (design §5.3, approach A) — a local
 * entity of the account, which is the account it came from (design §5.6).
 * Never deleted: an undo marks it undone and keeps it (R7). Its factory
 * refuses a shape no write makes (a plain `Error`, a 500): an amount not
 * above 0, or a receipt or an obligation where its kind has none or lacks one.
 */
/**
 * A settlement as everything outside its account reads it (design R7): a
 * frozen copy — undoing one goes through the account, which checks it.
 */
export interface AccountSettlementView extends StoredAccountSettlement {
  /** Not undone. */
  readonly active: boolean;
}

export class AccountSettlement extends Entity implements CountedSettlement {
  readonly kind: AccountSettlementKind;
  readonly receiptReference: string | null;
  readonly obligation: SettledObligationRef | null;
  readonly amount: bigint;
  readonly by: AccountActor;
  readonly at: Date;
  readonly version: number;
  private undone: SettlementUndo | null;

  private constructor(
    id: Identity,
    fields: AccountSettlementFields,
    undo: SettlementUndo | null,
  ) {
    super(id);
    assertShape(id.asString(), fields);
    this.kind = fields.kind;
    this.receiptReference = fields.receiptReference;
    this.obligation =
      fields.obligation === null ? null : { ...fields.obligation };
    this.amount = fields.amount;
    this.by = fields.by;
    this.at = fields.at;
    this.version = fields.version;
    this.undone = undo;
  }

  /** A new active settlement, with an identity of its own. */
  static made(fields: AccountSettlementFields): AccountSettlement {
    return new AccountSettlement(Identity.new(), fields, null);
  }

  static fromPersistence(stored: StoredAccountSettlement): AccountSettlement {
    return new AccountSettlement(
      Identity.fromString(stored.id),
      stored,
      stored.undo,
    );
  }

  /** A frozen copy, for reading outside the account. */
  view(): AccountSettlementView {
    return Object.freeze({
      id: this.id.asString(),
      kind: this.kind,
      receiptReference: this.receiptReference,
      obligation:
        this.obligation === null ? null : Object.freeze({ ...this.obligation }),
      amount: this.amount,
      by: this.by,
      at: this.at,
      version: this.version,
      undo: this.undone,
      active: this.active,
    });
  }

  get undo(): SettlementUndo | null {
    return this.undone;
  }

  get active(): boolean {
    return this.undone === null;
  }

  /** Undone for good. */
  markUndone(undo: SettlementUndo): void {
    if (!this.active) {
      throw new Error(`Settlement ${this.id.asString()} is already undone`);
    }
    this.undone = undo;
  }
}

function assertShape(id: string, fields: AccountSettlementFields): void {
  if (fields.amount <= 0n) {
    throw new Error(
      `Settlement ${id} moves ${fields.amount} Rials, not above 0`,
    );
  }
  const takesReceipt = fields.kind !== 'credit-spend';
  const settlesObligation = fields.kind !== 'credit-move';
  if (takesReceipt !== (fields.receiptReference !== null)) {
    throw new Error(
      `A ${fields.kind} ${takesReceipt ? 'takes' : 'takes no'} receipt (settlement ${id})`,
    );
  }
  if (settlesObligation !== (fields.obligation !== null)) {
    throw new Error(
      `A ${fields.kind} ${settlesObligation ? 'settles' : 'settles no'} obligation (settlement ${id})`,
    );
  }
}
