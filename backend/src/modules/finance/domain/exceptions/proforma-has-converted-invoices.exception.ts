import { DomainException } from '@framework/domain';

/**
 * A void or step back of a pro-forma with an active conversion (design C6):
 * undo the conversions first. 409 `proforma-has-converted-invoices`.
 */
export class ProformaHasConvertedInvoices extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} has converted invoices`);
  }
}
