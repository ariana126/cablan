import { CalendarDate } from './calendar-date.vo';
import { ProformaCustomer } from './proforma-summary';

/**
 * A sales invoice, or the part of one, that no pro-forma stands behind
 * (area 6, design §4.5) — read live, never stored (D4). Finance has no
 * obligations for it yet, so the sales plan says how much it is missing.
 */
export interface UnlinkedInvoice {
  /** The sales data's opaque key of the invoice. */
  readonly reference: string;
  /** The number the office knows. */
  readonly number: string;
  readonly date: CalendarDate;
  /** `null` when the invoice's customer matches no detail account. */
  readonly customer: ProformaCustomer | null;
  /** In Rial, above 0: its lines with no series-20 pro-forma. */
  readonly amount: bigint;
}
