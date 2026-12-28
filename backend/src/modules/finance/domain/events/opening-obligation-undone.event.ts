import { CustomerAccountEvent } from './customer-account-event';
import { OpeningObligationSnapshot } from './opening-obligation-snapshot';

/** An opening obligation recorded by mistake was undone, with a reason. */
export class OpeningObligationUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly openingObligation: OpeningObligationSnapshot,
  ) {
    super(detailCode, customerName, reason);
  }
}
