import { DomainException } from '@framework/domain';

/** The sales data now gives the return part another amount than the one the user saw. 409 `return-amount-changed`. */
export class ReturnAmountChanged extends DomainException {
  constructor(public readonly partReference: string) {
    super(
      `The amount of return ${partReference} has changed since it was read`,
    );
  }
}
