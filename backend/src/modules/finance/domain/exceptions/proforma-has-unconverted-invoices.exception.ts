import { DomainException } from '@framework/domain';

/** A void or close of a pro-forma the sales data links an invoice to that is not converted (area 7b, design §5.1): convert it first, so delivered goods stay owed. 409 `proforma-has-unconverted-invoices`. */
export class ProformaHasUnconvertedInvoices extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} has invoices not converted`);
  }
}
