import { ReceiptSnapshot, SettledAmountSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/**
 * A bounced cheque was returned to unpaid (area 5), with a reason: every
 * allocation from it undone (each obligation and its amount) and the credit
 * it brought moved back (`null` when it brought none).
 */
export class ChequeReturnedToUnpaid extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly receipt: ReceiptSnapshot,
    public readonly allocations: readonly SettledAmountSnapshot[],
    public readonly creditMovedBack: string | null,
  ) {
    super(detailCode, customerName, reason);
  }
}
