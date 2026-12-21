import { CustomerAccountEvent } from './customer-account-event';

/** The customer's opening credit was set by the System Admin, with a reason (design R8): before and after, as decimal Rial text. */
export class OpeningCreditSet extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly from: string,
    public readonly to: string,
  ) {
    super(detailCode, customerName, reason);
  }
}
