import { DomainException } from '@framework/domain';

/**
 * The invoice has settlement terms of its own in force (area 3b), and with
 * them, what is already converted of it and this conversion would owe more
 * than the invoice. 409 `invoice-has-own-terms`.
 */
export class InvoiceHasOwnTerms extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `Invoice ${reference} has terms of its own: converting it would owe the same sale twice`,
    );
  }
}
