import { DomainException } from '@framework/domain';

/** An opening obligation's amount is not above 0. 400 `opening-obligation-amount-zero`. */
export class OpeningObligationAmountZero extends DomainException {
  constructor(public readonly detailCode: string) {
    super(`An opening obligation of ${detailCode} is not above 0`);
  }
}
