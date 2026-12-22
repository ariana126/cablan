import { DomainException } from '@framework/domain';

/** A fixed due date before the invoice’s own date. 400 `invoice-term-due-before-invoice`. */
export class InvoiceTermDueBeforeInvoice extends DomainException {
  constructor(public readonly reference: string) {
    super(`A term of invoice ${reference} is due before the invoice`);
  }
}
