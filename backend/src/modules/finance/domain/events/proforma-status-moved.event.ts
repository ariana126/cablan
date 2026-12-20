import { DomainEvent } from '@framework/domain';

import { ProformaStatusName } from '../value/proforma-status-name';

/**
 * What every move of a pro-forma's status records (design §6): the statuses
 * before and after, the reason (`null` for an approval), the approval date
 * as ISO `YYYY-MM-DD` (an approval only, else `null`), and the pro-forma's
 * number and customer name as they stood at the move (`customerName` `null`
 * when the customer matches no detail account) — the subject of its audit
 * entry. `reference` is the sales data's key for the pro-forma.
 */
export abstract class ProformaStatusMoved implements DomainEvent {
  constructor(
    public readonly reference: string,
    public readonly number: string,
    public readonly customerName: string | null,
    public readonly fromStatus: ProformaStatusName,
    public readonly toStatus: ProformaStatusName,
    public readonly reason: string | null,
    public readonly approvalDate: string | null,
  ) {}
}

export {
  type ProformaMoveName,
  type ProformaStatusName,
} from '../value/proforma-status-name';
