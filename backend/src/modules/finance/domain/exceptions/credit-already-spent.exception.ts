import { DomainException } from '@framework/domain';

/** Moving the credit back to its receipt — one move, or all of a bounced cheque's (area 5) — would take the balance below 0: it was spent (design R7). 400 `credit-already-spent`. */
export class CreditAlreadySpent extends DomainException {
  constructor(
    public readonly detailCode: string,
    /** The move undone, or the cheque returned. */
    public readonly undone: string,
  ) {
    super(
      `The credit ${undone} brought to customer account ${detailCode} was spent`,
    );
  }
}
