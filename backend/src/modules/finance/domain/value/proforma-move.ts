import { CalendarDate } from './calendar-date.vo';
import {
  ProformaHistoryMove,
  ProformaStatusName,
} from './proforma-status-name';

/** Who made a move: the user's id and their name as it stood then. */
export interface ProformaActor {
  readonly userId: string;
  readonly name: string;
}

/**
 * One entry in a pro-forma's history — never edited, never deleted (design
 * §2): a status move or (area 2) a save of its terms or deliveries, which
 * keeps the status (`fromStatus` = `toStatus`). `reason` is `null` for an
 * approval, which needs none, for a terms or deliveries save while
 * awaiting, and for a conversion as proposed with none given; `approvalDate` is set for an approval only. Its place in the
 * history is its recording order — entries of one instant keep it.
 */
export interface ProformaMove {
  readonly move: ProformaHistoryMove;
  readonly fromStatus: ProformaStatusName;
  readonly toStatus: ProformaStatusName;
  readonly by: ProformaActor;
  readonly at: Date;
  readonly reason: string | null;
  readonly approvalDate: CalendarDate | null;
  /** The invoice a conversion or its undo was about (area 3); `null` otherwise. */
  readonly invoiceReference: string | null;
  /** The return decision that put goods back into forecast, or was undone (area 7); absent for any other. */
  readonly returnDecisionId?: string;
  /** The other pro-forma (area 7b): the old one of a link made or removed, or the new one whose replacement voided or closed this one; absent for any other. */
  readonly linkedReference?: string;
}
