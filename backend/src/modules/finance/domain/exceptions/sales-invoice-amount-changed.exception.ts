import { DomainException } from '@framework/domain';

/** The sales data now gives another unlinked amount for the invoice than the one the terms were entered for. 409 `sales-invoice-amount-changed`. */
export class SalesInvoiceAmountChanged extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `The unlinked amount of invoice ${reference} has changed since it was read`,
    );
  }
}
