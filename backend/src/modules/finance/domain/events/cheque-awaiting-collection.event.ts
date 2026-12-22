import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A bounced cheque was left to be collected again, its settlements kept (area 5), with a reason. */
export class ChequeAwaitingCollection extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
  ) {
    super(detailCode, customerName, reason);
  }
}
