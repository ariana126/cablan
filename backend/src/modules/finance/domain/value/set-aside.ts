import { Entity, Identity } from '@framework/domain';

import { AccountActor } from './account-settlement';

/** Who did one side of a set-aside, when, why, and by which write of the account. */
export interface SetAsideAct {
  readonly by: AccountActor;
  readonly at: Date;
  readonly reason: string;
  /** The account's version the write produced. */
  readonly version: number;
}

export interface StoredSetAside {
  readonly id: string;
  readonly receiptReference: string;
  readonly setAside: SetAsideAct;
  readonly broughtBack: SetAsideAct | null;
}

/**
 * A receipt taken out of the sales process («خارج از فرآیند فروش», design
 * R6), with a reason — a local entity of the customer's account. Never
 * deleted: bringing it back marks it and keeps it, and the receipt may be
 * set aside again by a new one.
 */
/** A set-aside as everything outside its account reads it: a frozen copy. */
export interface SetAsideView extends StoredSetAside {
  /** Not brought back. */
  readonly inForce: boolean;
}

export class SetAside extends Entity {
  readonly receiptReference: string;
  readonly setAside: SetAsideAct;
  private back: SetAsideAct | null;

  private constructor(
    id: Identity,
    receiptReference: string,
    setAside: SetAsideAct,
    broughtBack: SetAsideAct | null,
  ) {
    super(id);
    this.receiptReference = receiptReference;
    this.setAside = setAside;
    this.back = broughtBack;
  }

  /** A new set-aside, in force, with an identity of its own. */
  static made(receiptReference: string, act: SetAsideAct): SetAside {
    return new SetAside(Identity.new(), receiptReference, act, null);
  }

  static fromPersistence(stored: StoredSetAside): SetAside {
    return new SetAside(
      Identity.fromString(stored.id),
      stored.receiptReference,
      stored.setAside,
      stored.broughtBack,
    );
  }

  /** A frozen copy, for reading outside the account. */
  view(): SetAsideView {
    return Object.freeze({
      id: this.id.asString(),
      receiptReference: this.receiptReference,
      setAside: this.setAside,
      broughtBack: this.back,
      inForce: this.inForce(),
    });
  }

  get broughtBack(): SetAsideAct | null {
    return this.back;
  }

  /** Not brought back. */
  inForce(): boolean {
    return this.back === null;
  }

  /** Brought back for good. */
  bringBack(act: SetAsideAct): void {
    if (!this.inForce()) {
      throw new Error(
        `Receipt ${this.receiptReference} was already brought back (set-aside ${this.id.asString()})`,
      );
    }
    this.back = act;
  }
}
