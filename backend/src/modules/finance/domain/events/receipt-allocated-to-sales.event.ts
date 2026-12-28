import { ReceiptState } from '../value/triage-decision';
import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A receipt was allocated to sales («تخصیص به فروش»): from pending, or — with a reason — from set aside. */
export class ReceiptAllocatedToSales extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string | null,
    public readonly receipt: ReceiptSnapshot,
    /** Where it stood before. */
    public readonly from: Exclude<ReceiptState, 'to-sales'>,
  ) {
    super(detailCode, customerName, reason);
  }
}
