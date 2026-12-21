import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** Part of a receipt was moved to the customer's credit (design R4). */
export class MovedToCredit extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    public readonly receipt: ReceiptSnapshot,
    public readonly amount: string,
  ) {
    super(detailCode, customerName, null);
  }
}
