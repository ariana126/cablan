import { DomainException } from '@framework/domain';

/** More than the obligation still owes (design §5.3; none settled beyond its amount). 400 `obligation-amount-exceeded`. */
export class ObligationAmountExceeded extends DomainException {
  constructor(
    public readonly documentReference: string,
    public readonly obligationId: string,
  ) {
    super(
      `More than obligation ${obligationId} of ${documentReference} still owes`,
    );
  }
}
