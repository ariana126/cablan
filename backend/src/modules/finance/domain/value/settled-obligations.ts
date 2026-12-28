import {
  CountedSettlement,
  obligationSettled,
  ObligationSource,
} from './account-amounts';
import { Obligation } from './obligation';

/**
 * One active settlement of an obligation — a pro-forma's, an invoice's or an
 * opening one — from whichever customer account it came (design §5.6, §5.7): an allocation of a receipt,
 * a credit spend, what a sales return took off it (area 7), or what closing
 * its pro-forma released of it (area 7b). What goes to credit settles no
 * obligation and is never one.
 */
export interface ActiveSettlement {
  readonly id: string;
  readonly kind: 'allocation' | 'credit-spend' | 'return' | 'release';
  /** The account it came from: its customer's detail code. */
  readonly accountDetailCode: string;
  readonly source: ObligationSource;
  readonly obligationId: string;
  /** In Rial. */
  readonly amount: bigint;
  /** An allocation's receipt; `null` for any other kind. */
  readonly receiptReference: string | null;
  /** (Area 5) the bounces of that receipt its account awaits the collection of (`ChequeBounce.reference`); `[]` without a receipt. */
  readonly awaitedBounces: readonly string[];
  /** The return decision a `return` belongs to (area 7); `null` for any other. */
  readonly returnDecisionId: string | null;
  readonly at: Date;
}

/**
 * What is settled of a document's obligations now (design §5.7), as the
 * customer accounts answer it — what its record reads before a write that
 * would take obligations out, what a settlement on a customer's account
 * checks against, and what its page shows.
 *
 * Whether it was read under the lock every payment of those obligations
 * takes — the customer's (design §5.8), or an invoice's own (area 3b) — is
 * part of the value (`readUnderLock`): a write that takes obligations out, or settles
 * one, must decide on a read the lock made current, and refuses one made
 * without it. A page's read is made without it.
 */
export class SettledObligations {
  private constructor(
    private readonly settlements: readonly ActiveSettlement[],
    /** Read inside the transaction holding that lock. */
    readonly readUnderLock: boolean,
  ) {}

  /** A read made without the lock — a page's. */
  static of(settlements: readonly ActiveSettlement[]): SettledObligations {
    return new SettledObligations([...settlements], false);
  }

  /** A read made holding the lock — what a write decides on. */
  static underLock(
    settlements: readonly ActiveSettlement[],
  ): SettledObligations {
    return new SettledObligations([...settlements], true);
  }

  /** Nothing settled, as read under the lock — a document no account has settled. */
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
      { source: on[0].source, obligationId },
      on.map((settlement) => counted(settlement)),
    );
  }

  /** Of what is settled of `obligationId`, what closing its pro-forma released (area 7b): no longer owed, though nothing paid it. */
  releasedOn(obligationId: string): bigint {
    return this.on(obligationId)
      .filter((settlement) => settlement.kind === 'release')
      .reduce((total, settlement) => total + settlement.amount, 0n);
  }

  /** The same read less the settlements with these ids — what stands once a write has undone them. */
  without(settlementIds: ReadonlySet<string>): SettledObligations {
    return new SettledObligations(
      this.settlements.filter(({ id }) => !settlementIds.has(id)),
      this.readUnderLock,
    );
  }

  /** Of `obligations`, those with an active settlement, in the order given. */
  settledAmong(obligations: readonly Obligation[]): Obligation[] {
    return obligations.filter(
      (obligation) => this.settledOn(obligation.id.asString()) > 0n,
    );
  }

  /** Some settlement came from another account than `detailCode`'s (`null`: a document with no detail code). */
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
      source: settlement.source,
      obligationId: settlement.obligationId,
    },
    amount: settlement.amount,
    active: true,
  };
}
