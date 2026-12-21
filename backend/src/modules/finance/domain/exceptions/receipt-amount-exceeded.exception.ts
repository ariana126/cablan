import { DomainException } from '@framework/domain';

/** More than the receipt has unallocated (design §5.3; no receipt counted twice). 400 `receipt-amount-exceeded`. */
export class ReceiptAmountExceeded extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `More than receipt ${receiptReference} of customer ${detailCode} has left`,
    );
  }
}
