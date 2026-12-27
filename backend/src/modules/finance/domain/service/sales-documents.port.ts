import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaLine } from '@finance/domain/value/proforma-line';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { ReturnPart } from '@finance/domain/value/return-part';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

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
   * The lines of the pro-forma `proformaByReference` would find, in the
   * source's order: `null` when there is no such series-20 pro-forma dated on
   * or after `start`, `[]` when it has no lines. One read.
   */
  proformaLines(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaLine[] | null>;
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
  /**
   * The sales invoices dated on or after `start` with an amount no series-20
   * pro-forma dated on or after `start` stands behind (area 6, design §4.5;
   * area 3b, I4) — a partly linked invoice for the unlinked part, a fully
   * linked one not at all — in no particular order. One read, never one per
   * customer.
   */
  invoicesWithoutProformaSince(
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]>;
  /** (Area 8) those of `invoicesWithoutProformaSince` whose customer has this detail code. */
  invoicesWithoutProformaOf(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]>;
  /**
   * The sales invoices with these references, whatever their date or link
   * (area 3b) — one wholly linked with an `amount` of 0. `start` decides only
   * which pro-formas count as linked. One read; an invoice the sales data no
   * longer holds is simply not answered, and none asked asks nothing.
   */
  invoicesByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]>;
  /**
   * Every customer's receipts dated on or after `start` (area 4, design
   * §5.1), cheque lines split into their cheques where they add up alike,
   * in no particular order. One read for the customer list, never one per
   * customer.
   */
  receiptsSince(start: FinanceStartDate): Promise<Receipt[]>;
  /** The receipts of the customer with this detail code dated on or after `start`, as `receiptsSince` answers them. */
  receiptsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<Receipt[]>;
  /**
   * The receipts with these references, whatever their date or customer —
   * a receipt with settlements the sales data moved or re-dated (design
   * §5.6). One read; a reference it no longer holds is simply not answered.
   */
  receiptsByReferences(references: readonly string[]): Promise<Receipt[]>;
  /**
   * Every sales return dated on or after `start` (area 7, design §5.1), one
   * part per invoice and pro-forma it takes from, its lines of the two
   * summed, in no particular order. Its pro-forma is one of series 20 dated
   * on or after `start`, or none; its invoice is named whatever its date.
   * One read, never one per customer.
   */
  returnsSince(start: FinanceStartDate): Promise<ReturnPart[]>;
  /** The returns of the customer with this detail code dated on or after `start`, as `returnsSince` answers them. */
  returnsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<ReturnPart[]>;
  /**
   * The return parts with these references, whatever their date or customer
   * — a decided return the sales data moved or re-dated. `start` decides
   * only which pro-formas count. One read; a part it no longer holds is
   * simply not answered, and none asked asks nothing.
   */
  returnsByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<ReturnPart[]>;
}
