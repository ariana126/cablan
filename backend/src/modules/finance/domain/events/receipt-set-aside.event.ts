import { ReceiptState } from '../value/triage-decision';
import { ReceiptSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A receipt was set aside («کنار گذاشتن»), with a reason: from pending, or back from sales. */
export class ReceiptSetAside extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
    /** Where it stood before. */
    public readonly from: Exclude<ReceiptState, 'set-aside'>,
  ) {
    super(detailCode, customerName, reason);
  }
}
