import { DomainException } from '@framework/domain';

/** The obligation's document is another customer's in the sales data now (design R3). 400 `obligation-of-another-customer`. */
export class ObligationOfAnotherCustomer extends DomainException {
  constructor(
    public readonly documentReference: string,
    public readonly obligationId: string,
  ) {
    super(
      `Obligation ${obligationId} of ${documentReference} is another customer's`,
    );
  }
}
