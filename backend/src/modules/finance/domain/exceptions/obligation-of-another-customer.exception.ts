import { DomainException } from '@framework/domain';

/** The obligation's document is another customer's in the sales data now (design R3). 400 `obligation-of-another-customer`. */
export class ObligationOfAnotherCustomer extends DomainException {
  constructor(
    public readonly documentReference: string,
    /** `null` when the document itself was refused (area 7's return, whose invoice may have no obligation). */
    public readonly obligationId: string | null,
  ) {
    super(
      obligationId === null
        ? `${documentReference} is another customer's`
        : `Obligation ${obligationId} of ${documentReference} is another customer's`,
    );
  }
}
