import { DomainException } from '@framework/domain';

/** An invoice finance keeps no terms for: not in the sales data from the start date on, with nothing unlinked, or — asked to be removed or opened — with no record (area 3b). 404 `sales-invoice-not-found`. */
export class SalesInvoiceNotFound extends DomainException {
  constructor(public readonly reference: string) {
    super(`No sales invoice ${reference} without a pro-forma`);
  }
}
