import { DomainException } from '@framework/domain';

/** The pro-forma's record has no such obligation. 404 `obligation-not-found`. */
export class ObligationNotFound extends DomainException {
  constructor(
    public readonly proformaReference: string,
    public readonly obligationId: string,
  ) {
    super(`Pro-forma ${proformaReference} has no obligation ${obligationId}`);
  }
}
