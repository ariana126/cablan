import { CustomerAccountEvent } from './customer-account-event';
import { ReturnSnapshot } from './return-snapshot';

/** A return decision was undone whole, with a reason (area 7, design §5.4). */
export class ReturnDecisionUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly salesReturn: ReturnSnapshot,
  ) {
    super(detailCode, customerName, reason);
  }
}
