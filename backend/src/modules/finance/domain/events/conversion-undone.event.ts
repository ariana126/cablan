import { DomainEvent } from '@framework/domain';

/**
 * An invoice's conversion on a pro-forma was undone (area 3, design §5.4),
 * with its reason. `invoiceNumber` is the invoice's number as the sales data
 * gives it now, `null` when it no longer holds the invoice.
 */
export class ConversionUndone implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string,
    public readonly customerName: string | null,
    public readonly invoiceReference: string,
    public readonly invoiceNumber: string | null,
    public readonly reason: string,
  ) {}
}
