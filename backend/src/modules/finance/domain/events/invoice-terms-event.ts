import { DomainEvent } from '@framework/domain';

/**
 * What every write of an invoice's terms records (area 3b): the sales data's
 * key of the invoice, and its number and customer name as they stood (the
 * subject of its audit entry) — each `null` when the sales data no longer
 * holds the invoice, the name for an unknown customer too — and the reason,
 * `null` when none was given.
 */
export abstract class InvoiceTermsEvent implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string | null,
    public readonly customerName: string | null,
    public readonly reason: string | null,
  ) {}
}
