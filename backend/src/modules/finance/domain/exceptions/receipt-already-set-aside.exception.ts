import { DomainException } from '@framework/domain';

/** The receipt is set aside already. 400 `receipt-already-set-aside`. */
export class ReceiptAlreadySetAside extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} is already set aside`,
    );
  }
}
