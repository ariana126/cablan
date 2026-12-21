import { DomainException } from '@framework/domain';

/** The opening credit would leave the customer's balance below 0: more is spent (design §5.3). 400 `credit-balance-negative`. */
export class CreditBalanceNegative extends DomainException {
  constructor(public readonly detailCode: string) {
    super(`That opening credit takes customer ${detailCode}'s balance below 0`);
  }
}
