import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A move to credit was undone — the credit moved back to its receipt — with a reason (design R7). */
export class CreditMoveUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
    public readonly amount: string,
  ) {
    super(detailCode, customerName, reason);
  }
}
