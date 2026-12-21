import { ApplicationException } from '@framework/application';

/**
 * The sales data links no such invoice to the pro-forma now (area 3).
 * 404 `proforma-invoice-not-found`.
 */
export class ProformaInvoiceNotFound extends ApplicationException {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {
    super(
      `The sales data links no invoice ${invoiceReference} to pro-forma ${reference}`,
    );
  }
}
