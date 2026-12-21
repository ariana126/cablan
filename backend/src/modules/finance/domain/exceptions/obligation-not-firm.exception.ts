import { DomainException } from '@framework/domain';

/** Only an active firm obligation is settled (design R5): this one is a forecast, or out. 400 `obligation-not-firm`. */
export class ObligationNotFirm extends DomainException {
  constructor(
    public readonly proformaReference: string,
    public readonly obligationId: string,
  ) {
    super(
      `Obligation ${obligationId} of pro-forma ${proformaReference} is not an active firm one`,
    );
  }
}
