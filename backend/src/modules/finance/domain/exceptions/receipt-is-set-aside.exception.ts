import { DomainException } from '@framework/domain';

/** The receipt is set aside («خارج از فرآیند فروش», design R6): nothing is allocated or moved from it. 400 `receipt-set-aside`. */
export class ReceiptIsSetAside extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(`Receipt ${receiptReference} of customer ${detailCode} is set aside`);
  }
}
