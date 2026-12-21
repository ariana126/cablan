import { CalendarDate } from './calendar-date.vo';

/** The customer a pro-forma is for, by its detail account. */
export interface ProformaCustomer {
  readonly detailCode: string;
  readonly name: string;
}

/**
 * The payment terms the sales team wrote in the sales data as free text
 * (design §2, T11): Nosa's payment method name and the pro-forma's
 * description, each `null` when absent or blank. Shown beside Cablan's own
 * terms as the hint to enter them from; never parsed.
 */
export interface ProformaPaymentTerms {
  readonly method: string | null;
  readonly description: string | null;
}

/**
 * A sales pro-forma as finance sees it, read live from the sales data
 * (ADR 0012) — never stored. Its series never reaches here: the port answers
 * with the series finance reads (20) only.
 */
export interface ProformaSummary {
  /** The source's key for the document, opaque: never parsed. */
  readonly reference: string;
  readonly number: string;
  readonly date: CalendarDate;
  /** `null` when the pro-forma records no validity date. */
  readonly validUntil: CalendarDate | null;
  /** `null` when the pro-forma's customer matches no detail account. */
  readonly customer: ProformaCustomer | null;
  /**
   * In Rial, exactly as Nosa stores it — never a float. Area 1's design
   * settles Rial against Toman for display; area 0 shows the stored number.
   */
  readonly finalAmount: bigint;
  readonly paymentTerms: ProformaPaymentTerms;
}
