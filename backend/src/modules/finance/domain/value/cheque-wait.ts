import { AccountActor } from './account-settlement';

/** Who left the cheque to be collected, when, why, and by which write of the account. */
export interface ChequeWaitAct {
  readonly by: AccountActor;
  readonly at: Date;
  readonly reason: string;
  /** The account's version the write produced. */
  readonly version: number;
}

/**
 * A bounced cheque left to be collected again («در انتظار وصول», area 5) —
 * a record of the customer's account, never changed or deleted. It counts
 * for the one bounce it was made for: should the cheque bounce again, the
 * decision is open again.
 */
export interface StoredChequeWait {
  readonly id: string;
  readonly receiptReference: string;
  /** The source's reference of the bounce (`ChequeBounce.reference`). */
  readonly bounceReference: string;
  readonly act: ChequeWaitAct;
}
