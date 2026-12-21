import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Receipt, ReceiptCustomer } from '@finance/domain/value/receipt';

/** A credit line on the customer's receivables ledger, as a source reads it. */
export interface ReceiptLine {
  /** The source's reference for the line. */
  readonly reference: string;
  /** What tells one voucher from another. */
  readonly voucherKey: string;
  readonly voucherNumber: string;
  /** The voucher's date. */
  readonly date: CalendarDate;
  readonly customer: ReceiptCustomer;
  readonly description: string | null;
  /** In whole Rial. */
  readonly amount: bigint;
}

/** A received cheque (`cfcd_Type = 0`) entered in a voucher, as a source reads it. */
export interface ReceiptCheque {
  /** The source's reference for the cheque — never one of a line's. */
  readonly reference: string;
  readonly voucherKey: string;
  /** Its customer's detail code. */
  readonly detailCode: string;
  readonly number: string;
  readonly bank: string | null;
  readonly dueDate: CalendarDate;
  /** In whole Rial. */
  readonly amount: bigint;
}

/**
 * The receipts design §5.1 reads from a source's credit lines and received
 * cheques, grouped per voucher and customer — what both the Nosa adapter and
 * the in-memory source answer, so the rule is written once:
 *
 * - no cheque of the customer in the voucher: each of its lines is a `cash`
 *   receipt, numbered (`lineInVoucher`) when it has several there;
 * - its lines add up to its cheques there: each cheque is a receipt instead
 *   (dated as the voucher, no description) and the lines are not shown;
 * - else its lines stay, as `cheque` receipts marked `chequeMismatch`.
 *
 * Receipts come in the lines' order, a group's cheques in the order given,
 * where the group's first line stood. A cheque with no line of its customer
 * in its voucher is no receipt.
 */
export function groupReceipts(
  lines: readonly ReceiptLine[],
  cheques: readonly ReceiptCheque[],
): Receipt[] {
  const groups = new Map<string, ReceiptLine[]>();
  for (const line of lines) {
    const key = groupKey(line.voucherKey, line.customer.detailCode);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups.entries()].flatMap(([key, group]) =>
    receiptsOf(
      group,
      cheques.filter(
        (cheque) => groupKey(cheque.voucherKey, cheque.detailCode) === key,
      ),
    ),
  );
}

function receiptsOf(
  lines: readonly ReceiptLine[],
  cheques: readonly ReceiptCheque[],
): Receipt[] {
  const [first] = lines;
  if (cheques.length > 0 && totalOf(cheques) === totalOf(lines)) {
    return cheques.map(
      (cheque): Receipt => ({
        reference: cheque.reference,
        kind: 'cheque',
        customer: first.customer,
        date: first.date,
        voucherNumber: first.voucherNumber,
        lineInVoucher: null,
        description: null,
        cheque: {
          number: cheque.number,
          bank: cheque.bank,
          dueDate: cheque.dueDate,
        },
        amount: cheque.amount,
        chequeMismatch: false,
      }),
    );
  }
  const mismatch = cheques.length > 0;
  return lines.map(
    (line, index): Receipt => ({
      reference: line.reference,
      kind: mismatch ? 'cheque' : 'cash',
      customer: line.customer,
      date: line.date,
      voucherNumber: line.voucherNumber,
      lineInVoucher: lines.length > 1 ? index + 1 : null,
      description: line.description,
      cheque: null,
      amount: line.amount,
      chequeMismatch: mismatch,
    }),
  );
}

function groupKey(voucherKey: string, detailCode: string): string {
  return `${voucherKey}\u0000${detailCode}`;
}

function totalOf(items: readonly { readonly amount: bigint }[]): bigint {
  let total = 0n;
  for (const item of items) total += item.amount;
  return total;
}
