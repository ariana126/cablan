import { DomainException } from '@framework/domain';

/** A removal of terms an invoice does not have. 409 `invoice-terms-missing`. */
export class InvoiceTermsMissing extends DomainException {
  constructor(public readonly reference: string) {
    super(`Invoice ${reference} has no settlement terms`);
  }
}
