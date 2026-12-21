import { DomainException } from '@framework/domain';

/** An invoice whose amount for the pro-forma is not above 0 (design §5.1). 409 `invoice-amount-zero`. */
export class InvoiceAmountZero extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {
    super(
      `Invoice ${invoiceReference}'s amount for pro-forma ${reference} is not above 0`,
    );
  }
}
