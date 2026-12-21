import { ApplicationException } from '@framework/application';

/**
 * The detail code names no customer account finance knows: no pro-forma
 * (any status) or receipt of it dated on or after the start date, and no
 * record of it. 404 `customer-account-not-found`.
 */
export class CustomerAccountNotFound extends ApplicationException {
  constructor(public readonly detailCode: string) {
    super(`No customer account ${detailCode}`);
  }
}
