import { DomainException } from '@framework/domain';

/** The returned invoice, with no pro-forma, has no terms in force yet (design §5.2). 400 `return-invoice-without-terms`. */
export class ReturnInvoiceWithoutTerms extends DomainException {
  constructor(public readonly invoiceReference: string) {
    super(
      `Invoice ${invoiceReference} has no terms, so its return cannot be decided`,
    );
  }
}
