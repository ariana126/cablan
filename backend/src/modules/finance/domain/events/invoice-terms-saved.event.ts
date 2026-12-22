import { InvoiceTermsEvent } from './invoice-terms-event';
import { SettlementTermSnapshot } from './settlement-snapshots';

/** A save of an invoice's terms: what was in force before (`null` for none) and after. */
export abstract class InvoiceTermsSaved extends InvoiceTermsEvent {
  constructor(
    reference: string,
    number: string | null,
    customerName: string | null,
    reason: string | null,
    public readonly before: readonly SettlementTermSnapshot[] | null,
    public readonly after: readonly SettlementTermSnapshot[],
  ) {
    super(reference, number, customerName, reason);
  }
}
