import { DomainException } from '@framework/domain';

/** An undo of an invoice with no active conversion on the pro-forma (design §5.4). 404 `invoice-conversion-not-found`. */
export class InvoiceConversionNotFound extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {
    super(
      `Invoice ${invoiceReference} has no active conversion on pro-forma ${reference}`,
    );
  }
}
