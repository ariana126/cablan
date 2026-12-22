import { CalendarDate } from './calendar-date.vo';
import { ChequeBounce, ChequeStanding } from './cheque-standing';

/**
 * What a receipt is (design R2): a cheque the sales data records as one
 * («چک»), or anything else on the customer's ledger (`cash`, «نقد/واریز»).
 * Nothing is guessed from the description.
 */
export const RECEIPT_KINDS = ['cheque', 'cash'] as const;
export type ReceiptKind = (typeof RECEIPT_KINDS)[number];

/** The customer a receipt came from, by its detail account. */
export interface ReceiptCustomer {
  readonly detailCode: string;
  readonly name: string;
}

/** A received cheque's own facts: its number, bank (when recorded) and due date, and what became of it (area 5). */
export interface ReceiptCheque {
  readonly number: string;
  readonly bank: string | null;
  readonly dueDate: CalendarDate;
  readonly standing: ChequeStanding;
}

/**
 * Money a customer paid, as the sales data holds it now (design §5.1, R1) —
 * read live, never stored: Cablan's records hold its reference alone (D4).
 * A credit line on the customer's receivables ledger dated on or after the
 * start date, or — when one set of a voucher's lines adds up to the cheques
 * the customer gave in it — each of those cheques instead (`cheque` set).
 */
export interface Receipt {
  /** The source's key, opaque: a line's and a cheque's are never confused. */
  readonly reference: string;
  readonly kind: ReceiptKind;
  readonly customer: ReceiptCustomer;
  /** The voucher's date — for a cheque, the day it was received, never its due date. */
  readonly date: CalendarDate;
  readonly voucherNumber: string;
  /**
   * A line's place (1-based) among the customer's several lines kept as
   * receipts in its voucher, in their order — `null` when it is the only one,
   * and for a split cheque.
   */
  readonly lineInVoucher: number | null;
  /** The ledger line's description; `null` for a split cheque, or none. */
  readonly description: string | null;
  /** A split cheque's facts; `null` for a line. */
  readonly cheque: ReceiptCheque | null;
  /** In whole Rial, rounded as area 0 rounds. */
  readonly amount: bigint;
  /** A line kept because no one set of its voucher's lines adds up to the customer's cheques in it (area 5, design §5.1). */
  readonly chequeMismatch: boolean;
}

/**
 * The bounce in force of `receipt` (area 5, design §5.2) — `null` for
 * anything but a split cheque, a cheque that never bounced, or one cashed.
 */
export function bounceOf(receipt: Receipt | null): ChequeBounce | null {
  return receipt?.cheque?.standing.bounce ?? null;
}

/**
 * How a receipt is named on the page, in the history and in the audit log
 * (the contract's "Receipt label"): «چک <number>» for a split cheque, else
 * «دریافت سند <voucher>» — « (<k>)» appended when the customer has several
 * lines in that voucher — else, when the sales data no longer holds it,
 * «دریافت <reference>».
 */
export function receiptLabel(
  receipt: Receipt | null,
  reference: string,
): string {
  if (receipt === null) return `دریافت ${reference}`;
  if (receipt.cheque !== null) return `چک ${receipt.cheque.number}`;
  const place =
    receipt.lineInVoucher === null ? '' : ` (${receipt.lineInVoucher})`;
  return `دریافت سند ${receipt.voucherNumber}${place}`;
}
