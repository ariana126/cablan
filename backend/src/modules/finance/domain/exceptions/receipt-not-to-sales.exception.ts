import { DomainException } from '@framework/domain';

/** The receipt is not allocated to sales (pending, or set aside): nothing is allocated or moved to credit from it. 400 `receipt-not-to-sales`. */
export class ReceiptNotToSales extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} is not allocated to sales`,
    );
  }
}
