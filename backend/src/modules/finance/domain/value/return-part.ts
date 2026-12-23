import { CalendarDate } from './calendar-date.vo';
import { ProformaCustomer } from './proforma-summary';

/**
 * What one sales return takes from one invoice, for one pro-forma or for
 * none (area 7, design T3) — read live, never stored: Cablan's records hold
 * its reference and the amounts they applied (D4). It is decided whole.
 */
export interface ReturnPart {
  /** The sales data's opaque key of the part. */
  readonly reference: string;
  /** The return's number, as the office knows it. */
  readonly number: string;
  readonly date: CalendarDate;
  /** `null` when the return's customer matches no detail account. */
  readonly customer: ProformaCustomer | null;
  /** The invoice returned; `null` when its original line cannot be found. */
  readonly invoice: {
    readonly reference: string;
    readonly number: string;
    readonly date: CalendarDate;
  } | null;
  /** The pro-forma (series 20, from the start date on) behind the returned lines; `null` for none. */
  readonly proforma: {
    readonly reference: string;
    readonly number: string;
  } | null;
  /** In Rial, above 0: its lines together. */
  readonly amount: bigint;
}
