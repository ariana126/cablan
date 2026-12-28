import { SettledObligationRef } from './account-amounts';
import { AccountActor } from './account-settlement';
import { TRIAGE_DECISION_KINDS, TriageDecisionKind } from './triage-decision';

/** What one entry of a customer account's history records. */
export const ACCOUNT_ACTIONS = [
  'allocate',
  'undo-allocation',
  'move-to-credit',
  'undo-credit-move',
  'spend-credit',
  'undo-credit-spend',
  'to-sales',
  'set-aside',
  // No longer written: a set-aside undone before receipt triage. Stored entries have it.
  'bring-back',
  'set-opening-credit',
  'return-cheque',
  'await-cheque',
  'decide-return',
  'undo-return',
  'free-proforma',
  'undo-release',
  'record-opening-obligation',
  'undo-opening-obligation',
] as const;
export type AccountAction = (typeof ACCOUNT_ACTIONS)[number];

/**
 * What the sales side reads of an account's history: not what the treasurer
 * decided a receipt is for, which may be a receipt sales never sees. The
 * triage's own page shows that. The contract's `AccountEntryView.action`.
 */
export type SalesAccountAction = Exclude<
  AccountAction,
  TriageDecisionKind | 'bring-back'
>;

const TRIAGE_ACTIONS: ReadonlySet<AccountAction> = new Set([
  ...TRIAGE_DECISION_KINDS,
  'bring-back',
]);

export function isSalesAction(
  action: AccountAction,
): action is SalesAccountAction {
  return !TRIAGE_ACTIONS.has(action);
}

export const SALES_ACCOUNT_ACTIONS: readonly SalesAccountAction[] =
  ACCOUNT_ACTIONS.filter((action) => isSalesAction(action));

/**
 * One entry of a customer account's history — never edited, never deleted:
 * one per row of a write (an allocation of two rows is two entries, one
 * `version`), so the account's version is the last entry's. A cheque
 * returned to unpaid (area 5) is its own entry and then one per settlement
 * undone, all of one version and reason. A return decision and its undo
 * (area 7) are one entry each, `amount` the return's. A pro-forma voided or
 * closed (area 7b) is one `free-proforma` entry naming it, `amount` the
 * total to credit (0 when none), then one per settlement undone or made, a
 * release's being `free-proforma` too, with its obligation. Recording
 * opening obligations is one entry per obligation, and undoing one is one,
 * each naming it in `obligation`, `amount` its own. `reason` is `null` where
 * the action needs none; `amount` is the settlement's, or the opening credit
 * set (`null` for a triage decision or a decision on a bounced cheque).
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
  /** The settlement it made or undid; `null` for a triage decision, opening credit, opening obligation or decision on a bounced cheque or a return. */
  readonly settlementId: string | null;
  /** The return decision it made or undid (area 7); absent for any other action. */
  readonly returnDecisionId?: string;
  /** The pro-forma whose payments a `free-proforma` freed (area 7b); absent for any other entry — a settlement's names its document in `obligation`. */
  readonly proformaReference?: string;
}
