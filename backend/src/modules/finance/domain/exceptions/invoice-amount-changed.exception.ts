import { DomainException } from '@framework/domain';

/**
 * The invoice's amount for the pro-forma in the sales data is no longer the
 * one the proposal was made from (design §5.7). 409 `invoice-amount-changed`.
 */
export class InvoiceAmountChanged extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {
    super(
      `Invoice ${invoiceReference}'s amount for pro-forma ${reference} has changed since the proposal`,
    );
  }
}
