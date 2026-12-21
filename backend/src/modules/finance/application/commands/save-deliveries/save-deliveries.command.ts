import { Delivery } from '@finance/domain/value/delivery-schedule';
import { Identity } from '@framework/domain';

/**
 * A save of a pro-forma's delivery schedule (area 2), by the signed-in user:
 * the whole schedule, possibly empty. `expectedVersion` and `reason` as for
 * `SaveSettlementTermsCommand`.
 */
export class SaveDeliveriesCommand {
  constructor(
    public readonly reference: string,
    public readonly expectedVersion: number,
    public readonly reason: string | null,
    public readonly deliveries: readonly Delivery[],
    public readonly actorId: Identity,
  ) {}
}
