import { CustomerAccount } from '../customer-account.aggregate';
import { Receipt } from './receipt';

/**
 * The receipts of `receipts` that sales sees on `account` (receipt triage):
 * its customer's in the sales data now, and allocated to sales by the
 * treasurer. None without an account record, since nothing is decided there.
 * Every sales read takes its receipts from here, so no total, flag or list
 * can disagree about a pending receipt or one set aside.
 */
export function receiptsToSales(
  receipts: readonly Receipt[],
  account: CustomerAccount | null,
): Receipt[] {
  if (account === null) return [];
  return receipts.filter(
    (receipt) =>
      receipt.customer.detailCode === account.detailCode() &&
      account.receiptStateOf(receipt.reference) === 'to-sales',
  );
}
