import { DomainException } from '@framework/domain';

/** More credit spent than the customer's balance (design R4). 400 `credit-balance-exceeded`. */
export class CreditBalanceExceeded extends DomainException {
  constructor(public readonly detailCode: string) {
    super(`More than customer ${detailCode}'s credit balance`);
  }
}
