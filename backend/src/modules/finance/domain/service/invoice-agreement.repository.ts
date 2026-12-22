import { InvoiceAgreement } from '../invoice-agreement.aggregate';

/**
 * Where invoices' agreements are kept (finance's own tables, area 3b). A
 * record holds the sales data's reference only, never what the sales data
 * says of the invoice (D4).
 */
export abstract class InvoiceAgreementRepository {
  /** The record of the invoice with this reference; `null` when nobody entered terms for it. */
  abstract find(reference: string): Promise<InvoiceAgreement | null>;

  /**
   * Writes the record as its writes since load leave it, and dispatches its
   * events, in one transaction (ADR 0007). Refuses a lost update — the
   * record was created or written by someone else since it was loaded — as
   * `InvoiceAgreementChanged`, writing nothing.
   */
  abstract save(agreement: InvoiceAgreement): Promise<void>;
}
