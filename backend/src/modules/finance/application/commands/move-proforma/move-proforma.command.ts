import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { Identity } from '@framework/domain';

/**
 * One move of a pro-forma's status, by the signed-in user. `expectedStatus`
 * is the status the user saw. `reason` is as typed (trimmed by the domain;
 * an approval ignores it); `approvalDate` is an approval's (`null` = today).
 */
export class MoveProformaCommand {
  constructor(
    public readonly reference: string,
    public readonly move: ProformaMoveName,
    public readonly expectedStatus: ProformaStatusName,
    public readonly reason: string | null,
    public readonly approvalDate: CalendarDate | null,
    public readonly actorId: Identity,
  ) {}
}
