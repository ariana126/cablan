import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';

/** A record's current status, for a list. */
export interface ProformaStatusRow {
  readonly reference: string;
  readonly status: ProformaStatusName;
  readonly approvalDate: CalendarDate | null;
}

/**
 * The read side of the status records: every record's current status in
 * one read, for the list to match by reference. A record whose pro-forma
 * left the sales data is answered too, and simply never matched.
 */
export abstract class ProformaStatusReader {
  abstract currentStatuses(): Promise<ProformaStatusRow[]>;
}
