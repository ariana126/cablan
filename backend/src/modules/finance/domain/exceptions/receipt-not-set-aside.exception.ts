import { DomainException } from '@framework/domain';

/** The receipt is not set aside, so there is nothing to bring back. 400 `receipt-not-set-aside`. */
export class ReceiptNotSetAside extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} is not set aside`,
    );
  }
}
