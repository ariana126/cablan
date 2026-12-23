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
  'return-cheque',
  'await-cheque',
  'decide-return',
  'undo-return',
  'free-proforma',
  'undo-release',
] as const;
export type AccountAction = (typeof ACCOUNT_ACTIONS)[number];

/**
 * One entry of a customer account's history — never edited, never deleted:
 * one per row of a write (an allocation of two rows is two entries, one
 * `version`), so the account's version is the last entry's. A cheque
 * returned to unpaid (area 5) is its own entry and then one per settlement
 * undone, all of one version and reason. A return decision and its undo
 * (area 7) are one entry each, `amount` the return's. A pro-forma voided or
 * closed (area 7b) is one `free-proforma` entry naming it, `amount` the
 * total to credit (0 when none), then one per settlement undone or made, a
 * release's being `free-proforma` too, with its obligation. `reason` is
 * `null` where the action needs none; `amount` is the settlement's, or the
 * opening credit set (`null` for a set-aside, a bring-back or a decision on a bounced cheque).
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
  /** The settlement it made or undid; `null` for a set-aside, bring-back, opening credit or decision on a bounced cheque or a return. */
  readonly settlementId: string | null;
  /** The return decision it made or undid (area 7); absent for any other action. */
  readonly returnDecisionId?: string;
  /** The pro-forma whose payments a `free-proforma` freed (area 7b); absent for any other entry — a settlement's names its document in `obligation`. */
  readonly proformaReference?: string;
}
