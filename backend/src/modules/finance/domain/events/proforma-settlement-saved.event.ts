import { DomainEvent } from '@framework/domain';

import { ProformaStatusName } from '../value/proforma-status-name';

/**
 * What every save of a pro-forma's terms or deliveries records (area 2): the
 * pro-forma's number and customer name as they stood (the subject of its
 * audit entry; `customerName` `null` for an unknown customer), its status at
 * the time, the reason (`null` while awaiting, when none is asked), and what
 * was saved before and after. `reference` is the sales data's key.
 */
export abstract class ProformaSettlementSaved<Snapshot> implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string,
    public readonly customerName: string | null,
    public readonly status: ProformaStatusName,
    public readonly reason: string | null,
    public readonly before: Snapshot,
    public readonly after: Snapshot,
  ) {}
}
