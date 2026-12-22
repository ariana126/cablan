import { DomainException } from '@framework/domain';

/** The receipt is no cheque with a bounce in force (area 5, design §5.2). 400 `cheque-not-bounced`. */
export class ChequeNotBounced extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Receipt ${receiptReference} of customer ${detailCode} is no bounced cheque`,
    );
  }
}
