import { DomainException } from '@framework/domain';

/** The cheque’s bounce is in force (area 5): nothing is allocated or moved to credit from it until it is cashed. 400 `cheque-bounced`. */
export class ChequeIsBounced extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(`Cheque ${receiptReference} of customer ${detailCode} has bounced`);
  }
}
