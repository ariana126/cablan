import { DomainException } from '@framework/domain';

/** The receipt is not among the customer's receipts in the sales data now (from the start date on). 404 `receipt-not-found`. */
export class ReceiptNotFound extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `No receipt ${receiptReference} of customer ${detailCode} in the sales data`,
    );
  }
}
