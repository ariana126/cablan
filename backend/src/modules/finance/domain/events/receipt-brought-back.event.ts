import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A receipt set aside was brought back into the sales process, with a reason (design R6). */
export class ReceiptBroughtBack extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
  ) {
    super(detailCode, customerName, reason);
  }
}
