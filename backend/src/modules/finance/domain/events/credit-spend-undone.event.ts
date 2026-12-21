import { ObligationSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';

/** A credit spend was undone, with a reason (design R7): its obligation and amount. */
export class CreditSpendUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly obligation: ObligationSnapshot,
    public readonly amount: string,
  ) {
    super(detailCode, customerName, reason);
  }
}
