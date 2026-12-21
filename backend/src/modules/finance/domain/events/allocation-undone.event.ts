import { ObligationSnapshot, ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** An allocation was undone, with a reason (design R7): its receipt, obligation and amount. */
export class AllocationUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
    public readonly obligation: ObligationSnapshot,
    public readonly amount: string,
  ) {
    super(detailCode, customerName, reason);
  }
}
