import { DomainException } from '@framework/domain';

/** An obligation of the invoice has an active settlement from another customer account (area 3b, as area 4's of a pro-forma). 400 `invoice-settled-from-another-account`. */
export class InvoiceSettledFromAnotherAccount extends DomainException {
  constructor(public readonly invoiceReference: string) {
    super(
      `Invoice ${invoiceReference} has settlements from another customer account`,
    );
  }
}
