import { CustomerAccountEvent } from './customer-account-event';
import { OpeningObligationSnapshot } from './opening-obligation-snapshot';

/** The System Admin recorded what the customer owed from before finance's start, with a reason: one obligation per row. */
export class OpeningObligationsRecorded extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly rows: readonly OpeningObligationSnapshot[],
  ) {
    super(detailCode, customerName, reason);
  }
}
