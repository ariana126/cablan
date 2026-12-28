import { ObligationSource } from './account-amounts';
import { ObligationKind } from './obligation';
import { SettledObligations } from './settled-obligations';

/**
 * An obligation as a settlement on a customer's account needs to know it
 * (design R3, §5.6), read when the write is made: its document's number and
 * customer in the sales data now, and its record's facts.
 */
export interface SettleableObligation {
  readonly source: ObligationSource;
  /** `null` for an opening obligation, which has no document. */
  readonly documentNumber: string | null;
  readonly obligationId: string;
  /** Its title as read (the contract's "Obligation title"). */
  readonly title: string;
  readonly kind: ObligationKind;
  readonly active: boolean;
  /** In Rial. */
  readonly amount: bigint;
  /** The document's customer in the sales data now; `null` when it has no detail code. */
  readonly customerDetailCode: string | null;
  /**
   * Every active settlement on its document's obligations, from whichever
   * account, read under the lock (design §5.6, §5.8): what decides
   * "settled from another account" and what the obligation still owes.
   */
  readonly settled: SettledObligations;
}

/**
 * What one row of a settlement (an allocation's, a credit spend's) names,
 * as the write found it: no such document in the sales data now (a
 * pro-forma of series 20 or an invoice, from the start date on), no such obligation in its record, or the
 * obligation.
 */
export type SettlementTarget =
  | {
      readonly found: 'no-document';
      readonly source: ObligationSource;
      readonly obligationId: string;
    }
  | {
      readonly found: 'no-obligation';
      readonly source: ObligationSource;
      readonly obligationId: string;
    }
  | { readonly found: 'obligation'; readonly obligation: SettleableObligation };

/** One row of an allocation or a credit spend: what it settles, and how much (in Rial, as typed). */
export interface SettlementRow {
  readonly target: SettlementTarget;
  readonly amount: bigint;
}
