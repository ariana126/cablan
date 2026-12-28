import { Receipt } from '@finance/domain/value/receipt';
import {
  ReceiptState,
  TriageDecisionKind,
} from '@finance/domain/value/triage-decision';

/** One receipt as «دریافت پرداخت» lists it: what the sales data holds of it now, and where its triage stands. */
export interface ReceiptTriageRow {
  readonly receipt: Receipt;
  readonly state: ReceiptState;
  /** Its latest decision's; `null` for none, or while it is pending. */
  readonly reason: string | null;
  /** Its customer's account's, for the next decision; 0 without a record. */
  readonly version: number;
}

export interface ReceiptTriageList {
  readonly rows: readonly ReceiptTriageRow[];
  /** Of the pending receipts among `rows`; `amount` in Rial. */
  readonly pendingTotal: { readonly count: number; readonly amount: bigint };
}

/** One decision on a receipt, as its history shows it. */
export interface ReceiptTriageHistoryEntry {
  /** The name as it stood. */
  readonly by: string;
  readonly at: Date;
  readonly kind: TriageDecisionKind;
  readonly reason: string | null;
}
