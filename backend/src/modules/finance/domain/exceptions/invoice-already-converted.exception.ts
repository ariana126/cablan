import { DomainException } from '@framework/domain';

/** An invoice with an active conversion on this pro-forma already (design §5.1). 409 `invoice-already-converted`. */
export class InvoiceAlreadyConverted extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {
    super(
      `Invoice ${invoiceReference} is already converted on pro-forma ${reference}`,
    );
  }
}
