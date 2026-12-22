import { CalendarDate } from './calendar-date.vo';
import { ProformaCustomer } from './proforma-summary';

/**
 * A sales invoice as the part of it no pro-forma stands behind (area 6,
 * design §4.5; area 3b) — read live, never stored (D4). Finance knows what
 * is owed of that part only once somebody enters its terms (area 3b).
 */
export interface UnlinkedInvoice {
  /** The sales data's opaque key of the invoice. */
  readonly reference: string;
  /** The number the office knows. */
  readonly number: string;
  readonly date: CalendarDate;
  /** `null` when the invoice's customer matches no detail account. */
  readonly customer: ProformaCustomer | null;
  /**
   * In Rial: its lines with no series-20 pro-forma from the start date on.
   * Above 0 in the read of the unlinked invoices; asked for by reference, an
   * invoice wholly linked has 0.
   */
  readonly amount: bigint;
  /** In Rial: every line of the invoice. */
  readonly totalAmount: bigint;
}
