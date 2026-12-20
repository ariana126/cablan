import { CalendarDate } from './calendar-date.vo';
import { ProformaMoveName, ProformaStatusName } from './proforma-status-name';

/** Who made a move: the user's id and their name as it stood then. */
export interface ProformaActor {
  readonly userId: string;
  readonly name: string;
}

/**
 * One move in a pro-forma's history — never edited, never deleted (design
 * §2). `reason` is `null` for an approval, which needs none; `approvalDate`
 * is set for an approval only.
 */
export interface ProformaMove {
  readonly move: ProformaMoveName;
  readonly fromStatus: ProformaStatusName;
  readonly toStatus: ProformaStatusName;
  readonly by: ProformaActor;
  readonly at: Date;
  readonly reason: string | null;
  readonly approvalDate: CalendarDate | null;
}
