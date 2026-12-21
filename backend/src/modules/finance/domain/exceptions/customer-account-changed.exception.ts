import { DomainException } from '@framework/domain';

/** The customer account is no longer at the version the user saw: someone else changed it meanwhile, or won the race to it. 409 `customer-account-changed`. */
export class CustomerAccountChanged extends DomainException {
  constructor(public readonly detailCode: string) {
    super(`Customer account ${detailCode} has changed since it was read`);
  }
}
