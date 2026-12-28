import { Entity, Identity } from '@framework/domain';

import { ObligationSource } from './account-amounts';
import { SettlementUndo } from './account-settlement';
import { CalendarDate } from './calendar-date.vo';

/** An opening obligation's title, wherever a term's title would show. */
export const OPENING_OBLIGATION_TITLE = 'تعهد اولیه';

/** Whose obligation a settlement of an opening obligation is: the account's own. */
export function openingSource(detailCode: string): ObligationSource {
  return { document: 'opening', reference: detailCode };
}

/** Who recorded or undid an opening obligation, when, why, and by which write of the account. */
export type OpeningAct = SettlementUndo;

export interface StoredOpeningObligation {
  readonly id: string;
  /** In Rial, above 0. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly recorded: OpeningAct;
  readonly undo: OpeningAct | null;
}

/** An opening obligation as everything outside its account reads it: a frozen copy. */
export interface OpeningObligationView extends StoredOpeningObligation {
  /** Not undone. */
  readonly active: boolean;
}

/**
 * What a customer owed from before finance's start («تعهد اولیه») — a local
 * entity of the customer's account, always firm, settled only from that
 * account. Never changed or deleted: an undo marks it undone and keeps it.
 * Refuses a shape no write makes (a plain `Error`, a 500).
 */
export class OpeningObligation extends Entity {
  private constructor(
    id: Identity,
    readonly amount: bigint,
    readonly dueDate: CalendarDate,
    readonly recorded: OpeningAct,
    private undone: OpeningAct | null,
  ) {
    super(id);
    if (amount <= 0n) {
      throw new Error(
        `Opening obligation ${id.asString()} is of ${amount} Rials, not above 0`,
      );
    }
  }

  /** A new active one, with an identity of its own. */
  static made(
    amount: bigint,
    dueDate: CalendarDate,
    recorded: OpeningAct,
  ): OpeningObligation {
    return new OpeningObligation(
      Identity.new(),
      amount,
      dueDate,
      recorded,
      null,
    );
  }

  static fromPersistence(stored: StoredOpeningObligation): OpeningObligation {
    return new OpeningObligation(
      Identity.fromString(stored.id),
      stored.amount,
      stored.dueDate,
      stored.recorded,
      stored.undo,
    );
  }

  /** Not undone. */
  get active(): boolean {
    return this.undone === null;
  }

  /** A frozen copy, for reading outside the account. */
  view(): OpeningObligationView {
    return Object.freeze({
      id: this.id.asString(),
      amount: this.amount,
      dueDate: this.dueDate,
      active: this.active,
      recorded: this.recorded,
      undo: this.undone,
    });
  }

  /** Undone for good. */
  markUndone(undo: OpeningAct): void {
    if (!this.active) {
      throw new Error(
        `Opening obligation ${this.id.asString()} is already undone`,
      );
    }
    this.undone = undo;
  }
}
