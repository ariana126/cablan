import { DomainException } from '@framework/domain';

/** Nothing allocated or moved to credit from the bounced cheque is active: there is nothing to decide (area 5). 400 `bounced-cheque-unused`. */
export class BouncedChequeUnused extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {
    super(
      `Nothing is used of bounced cheque ${receiptReference} of customer ${detailCode}`,
    );
  }
}
