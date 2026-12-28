import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Identity } from '@framework/domain';

/** One debt from before finance's start, as the user sent it. */
export interface OpeningObligationRow {
  /** In Rial: 0 is the account's refusal, not a validation error. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
}

/**
 * What the customer owed from before finance's start, one obligation per row,
 * with a reason, by the signed-in System Admin — the route admits no one else.
 */
export class RecordOpeningObligationsCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly rows: readonly OpeningObligationRow[],
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
