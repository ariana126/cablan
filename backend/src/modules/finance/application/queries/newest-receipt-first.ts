import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

/** What a receipt is ordered by, as the sales data holds it. */
export interface OrderedReceipt {
  readonly reference: string;
  readonly date: CalendarDate;
  readonly voucherNumber: string;
  readonly cheque: { readonly number: string } | null;
}

/** The order every list of receipts is in: by date (newest first), voucher number (highest first), the voucher's lines before its cheques, then cheque number and reference. */
export function newestReceiptFirst(
  left: OrderedReceipt,
  right: OrderedReceipt,
): number {
  if (left.date.isAfter(right.date)) return -1;
  if (left.date.isBefore(right.date)) return 1;
  const vouchers = numeric(right.voucherNumber, left.voucherNumber);
  if (vouchers !== 0) return vouchers;
  if ((left.cheque === null) !== (right.cheque === null)) {
    return left.cheque === null ? -1 : 1;
  }
  return (
    numeric(left.cheque?.number ?? '', right.cheque?.number ?? '') ||
    numeric(left.reference, right.reference)
  );
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
