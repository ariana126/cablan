import { ReceiptSnapshot, SettledAmountSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A receipt was allocated to obligations (design §5.3): the receipt and the rows, in the order given. */
export class ReceiptAllocated extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    public readonly receipt: ReceiptSnapshot,
    public readonly allocations: readonly SettledAmountSnapshot[],
  ) {
    super(detailCode, customerName, null);
  }
}
