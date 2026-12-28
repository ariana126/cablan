import { DomainException } from '@framework/domain';

/** The opening obligation was already undone. 400 `opening-obligation-already-undone`. */
export class OpeningObligationAlreadyUndone extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly openingObligationId: string,
  ) {
    super(
      `Opening obligation ${openingObligationId} of customer account ${detailCode} is already undone`,
    );
  }
}
