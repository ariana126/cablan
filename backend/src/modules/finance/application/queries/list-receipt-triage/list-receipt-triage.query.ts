import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ReceiptState } from '@finance/domain/value/triage-decision';

/** The customers' receipts with where their triage stands (receipt triage): those in one `state`, or `all`; of one day, or (`null`) of any. */
export class ListReceiptTriageQuery {
  constructor(
    public readonly state: ReceiptState | 'all',
    public readonly date: CalendarDate | null,
  ) {}
}
