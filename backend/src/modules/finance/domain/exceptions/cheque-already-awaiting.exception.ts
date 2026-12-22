import { DomainException } from '@framework/domain';

/** The cheque is awaiting collection already for this bounce (area 5). 400 `cheque-already-awaiting`. */
export class ChequeAlreadyAwaiting extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Cheque ${receiptReference} of customer ${detailCode} is already awaiting collection`,
    );
  }
}
