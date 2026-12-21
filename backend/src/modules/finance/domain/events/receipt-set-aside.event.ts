import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A receipt was set aside («خارج از فرآیند فروش», design R6), with a reason. */
export class ReceiptSetAside extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
  ) {
    super(detailCode, customerName, reason);
  }
}
