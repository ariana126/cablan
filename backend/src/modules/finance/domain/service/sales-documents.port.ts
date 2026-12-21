import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

/** Injection token of the `SalesDocuments` port. */
export const SALES_DOCUMENTS = Symbol('SalesDocuments');

/**
 * The sales documents finance reads live from where they are kept (Nosa,
 * ADR 0012), in finance's own words. Only an adapter knows the source.
 *
 * Every method may throw `SalesDataUnavailable`.
 */
export interface SalesDocuments {
  /**
   * The series-20 pro-formas dated on or after `start`, in no particular
   * order — an adapter bounds its read by `start`, though callers apply
   * `FinanceStartDate.includes` themselves too. A pro-forma whose customer is
   * unknown is kept, its customer `null`. Light on purpose — every list
   * read reaches the live source: `paymentTerms` is left empty (`method`
   * and `description` `null`); only `proformaByReference` reads it.
   */
  proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]>;

  /**
   * The one series-20 pro-forma with this reference, dated on or after
   * `start` — `null` when the sales data has none such (another series, an
   * earlier date, or no such document). One light read, with its
   * `paymentTerms` as the source has them.
   */
  proformaByReference(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaSummary | null>;
  /**
   * Every sales invoice dated on or after `start` that the sales data links
   * to a series-20 pro-forma (area 3, design §2) — one entry per invoice and
   * pro-forma, its amount for that pro-forma and its whole total — in no
   * particular order. One read for the list, never one per pro-forma.
   */
  invoicesLinkedSince(start: FinanceStartDate): Promise<LinkedInvoice[]>;
  /**
   * The invoices dated on or after `start` linked to the pro-forma with
   * this reference, as `invoicesLinkedSince` answers them; `[]` when none.
   */
  invoicesOfProforma(
    reference: string,
    start: FinanceStartDate,
  ): Promise<LinkedInvoice[]>;
}
