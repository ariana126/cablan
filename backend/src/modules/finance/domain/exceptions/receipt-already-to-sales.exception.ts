import { DomainException } from '@framework/domain';

/** The receipt is allocated to sales already. 409 `receipt-already-to-sales`. */
export class ReceiptAlreadyToSales extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} is already allocated to sales`,
    );
  }
}
