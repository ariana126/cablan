import { CalendarDate } from './calendar-date.vo';

/**
 * A sales invoice as the sales data links it to one pro-forma now (design
 * §2) — read live, never stored on finance's records (D4). One invoice may
 * carry several pro-formas: `amountForProforma` is its lines of this one,
 * `totalAmount` the whole invoice.
 */
export interface LinkedInvoice {
  /** The sales data's opaque key of the invoice. */
  readonly reference: string;
  /** The number the office knows. */
  readonly number: string;
  readonly date: CalendarDate;
  /** The pro-forma's reference (opaque, as `ProformaSummary.reference`). */
  readonly proformaReference: string;
  /** In Rial: the invoice's lines of this pro-forma. */
  readonly amountForProforma: bigint;
  /** In Rial: the whole invoice. */
  readonly totalAmount: bigint;
}
