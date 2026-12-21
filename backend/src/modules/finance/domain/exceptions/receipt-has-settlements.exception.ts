import { DomainException } from '@framework/domain';

/** Something is allocated or moved to credit from the receipt, so it is not set aside (design R6). 400 `receipt-has-settlements`. */
export class ReceiptHasSettlements extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} has active settlements`,
    );
  }
}
