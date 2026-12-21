import { SettledAmountSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** The customer's credit was spent on obligations (design R4): the rows, in the order given. */
export class CreditSpent extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    public readonly spends: readonly SettledAmountSnapshot[],
  ) {
    super(detailCode, customerName, null);
  }
}
