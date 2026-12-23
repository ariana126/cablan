import { DomainException } from '@framework/domain';

/** The returned invoice has no active conversion on its pro-forma yet (design §5.2). 400 `return-invoice-not-converted`. */
export class ReturnInvoiceNotConverted extends DomainException {
  constructor(public readonly invoiceReference: string) {
    super(
      `Invoice ${invoiceReference} is not converted, so its return cannot be decided`,
    );
  }
}
