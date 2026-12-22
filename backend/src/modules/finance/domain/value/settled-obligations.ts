import { CountedSettlement, obligationSettled } from './account-amounts';
import { Obligation } from './obligation';

/**
 * One active settlement of a pro-forma's obligation, from whichever
 * customer account it came (design §5.6, §5.7): an allocation of a receipt
 * or a credit spend. Moves to credit settle no obligation and are never one.
 */
export interface ActiveSettlement {
  readonly id: string;
  readonly kind: 'allocation' | 'credit-spend';
  /** The account it came from: its customer's detail code. */
  readonly accountDetailCode: string;
  readonly proformaReference: string;
  readonly obligationId: string;
  /** In Rial. */
  readonly amount: bigint;
  /** An allocation's receipt; `null` for a credit spend. */
  readonly receiptReference: string | null;
  /** (Area 5) the bounces of that receipt its account awaits the collection of (`ChequeBounce.reference`); `[]` for a credit spend. */
  readonly awaitedBounces: readonly string[];
  readonly at: Date;
}

/**
 * What is settled of a pro-forma's obligations now (design §5.7), as the
 * customer accounts answer it — what the pro-forma's record reads before a
 * write that would take obligations out, what a settlement on a customer's
 * account checks against, and what the pro-forma's page shows.
 *
 * Whether it was read under the customer lock of design §5.8 is part of the
 * value (`readUnderLock`): a write that takes obligations out, or settles
 * one, must decide on a read the lock made current, and refuses one made
 * without it. A page's read is made without it.
 */
export class SettledObligations {
  private constructor(
    private readonly settlements: readonly ActiveSettlement[],
    /** Read inside the transaction holding the customer lock (design §5.8). */
    readonly readUnderLock: boolean,
  ) {}

  /** A read made without the customer lock — a page's. */
  static of(settlements: readonly ActiveSettlement[]): SettledObligations {
    return new SettledObligations([...settlements], false);
  }

  /** A read made holding the customer lock of design §5.8 — what a write decides on. */
  static underCustomerLock(
    settlements: readonly ActiveSettlement[],
  ): SettledObligations {
    return new SettledObligations([...settlements], true);
  }

  /** Nothing settled, as read under the customer lock — a pro-forma no account has settled. */
  static none(): SettledObligations {
    return new SettledObligations([], true);
  }

  /** The receipts its allocations name, each once. */
  receiptReferences(): string[] {
    return [
      ...new Set(
        this.settlements.flatMap(({ receiptReference }) =>
          receiptReference === null ? [] : [receiptReference],
        ),
      ),
    ];
  }

  /** Every active settlement, in the order given. */
  list(): readonly ActiveSettlement[] {
    return [...this.settlements];
  }

  /** The active settlements on `obligationId`, oldest first. */
  on(obligationId: string): ActiveSettlement[] {
    return this.settlements
      .filter((settlement) => settlement.obligationId === obligationId)
      .toSorted((left, right) => left.at.getTime() - right.at.getTime());
  }

  /** What every account settled of `obligationId` (design §5.2), 0 when nothing. */
  settledOn(obligationId: string): bigint {
    const on = this.on(obligationId);
    if (on.length === 0) return 0n;
    return obligationSettled(
      { proformaReference: on[0].proformaReference, obligationId },
      on.map((settlement) => counted(settlement)),
    );
  }

  /** Of `obligations`, those with an active settlement, in the order given. */
  settledAmong(obligations: readonly Obligation[]): Obligation[] {
    return obligations.filter(
      (obligation) => this.settledOn(obligation.id.asString()) > 0n,
    );
  }

  /** Some settlement came from another account than `detailCode`'s (`null`: a pro-forma with no detail code). */
  fromAccountOtherThan(detailCode: string | null): boolean {
    return this.settlements.some(
      (settlement) => settlement.accountDetailCode !== detailCode,
    );
  }

  /** Holds the active settlement with this id. */
  includes(settlementId: string): boolean {
    return this.settlements.some(
      (settlement) => settlement.id === settlementId,
    );
  }
}

/** An active settlement as the §5.2 amounts count it. */
function counted(settlement: ActiveSettlement): CountedSettlement {
  return {
    kind: settlement.kind,
    receiptReference: settlement.receiptReference,
    obligation: {
      proformaReference: settlement.proformaReference,
      obligationId: settlement.obligationId,
    },
    amount: settlement.amount,
    active: true,
  };
}
