import { SettledObligationRef } from './account-amounts';
import { AccountActor } from './account-settlement';

/** What one entry of a customer account's history records (the contract's `AccountEntryView.action`). */
export const ACCOUNT_ACTIONS = [
  'allocate',
  'undo-allocation',
  'move-to-credit',
  'undo-credit-move',
  'spend-credit',
  'undo-credit-spend',
  'set-aside',
  'bring-back',
  'set-opening-credit',
] as const;
export type AccountAction = (typeof ACCOUNT_ACTIONS)[number];

/**
 * One entry of a customer account's history — never edited, never deleted:
 * one per row of a write (an allocation of two rows is two entries, one
 * `version`), so the account's version is the last entry's. `reason` is
 * `null` where the action needs none; `amount` is the settlement's, or the
 * opening credit set (`null` for a set-aside or bring-back).
 */
export interface AccountEntry {
  readonly action: AccountAction;
  readonly by: AccountActor;
  readonly at: Date;
  /** The account's version the write produced. */
  readonly version: number;
  readonly reason: string | null;
  readonly amount: bigint | null;
  readonly receiptReference: string | null;
  readonly obligation: SettledObligationRef | null;
  /** The settlement it made or undid; `null` for a set-aside, bring-back or opening credit. */
  readonly settlementId: string | null;
}
