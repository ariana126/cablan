import { DomainException } from '@framework/domain';

/** The obligation's pro-forma is another customer's in the sales data now (design R3). 400 `obligation-of-another-customer`. */
export class ObligationOfAnotherCustomer extends DomainException {
  constructor(
    public readonly proformaReference: string,
    public readonly obligationId: string,
  ) {
    super(
      `Obligation ${obligationId} of pro-forma ${proformaReference} is another customer's`,
    );
  }
}
