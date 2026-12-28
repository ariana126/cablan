import { DomainException } from '@framework/domain';

/** The customer's account has no such opening obligation. 404 `opening-obligation-not-found`. */
export class OpeningObligationNotFound extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly openingObligationId: string,
  ) {
    super(
      `Customer account ${detailCode} has no opening obligation ${openingObligationId}`,
    );
  }
}
