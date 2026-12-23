import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { Identity } from '@framework/domain';

/**
 * One move of a pro-forma's status, by the signed-in user. `expectedStatus`
 * is the status the user saw. `reason` is as typed (trimmed by the domain;
 * an approval ignores it); `approvalDate` is an approval's (`null` = today).
 * `expectedEnding` is what the user was shown a void or close would do
 * (area 7b), in Rial; the other moves ignore it.
 */
export class MoveProformaCommand {
  constructor(
    public readonly reference: string,
    public readonly move: ProformaMoveName,
    public readonly expectedStatus: ProformaStatusName,
    public readonly reason: string | null,
    public readonly approvalDate: CalendarDate | null,
    public readonly actorId: Identity,
    public readonly expectedEnding: {
      readonly toCredit: bigint;
      readonly released: bigint;
    } = NOTHING_FREED,
  ) {}
}
