import { DomainException } from '@framework/domain';

/** Moving the credit back to its receipt would take the balance below 0: it was spent (design R7). 400 `credit-already-spent`. */
export class CreditAlreadySpent extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly settlementId: string,
  ) {
    super(
      `The credit move ${settlementId} of customer account ${detailCode} was spent`,
    );
  }
}
