import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ReturnForecast } from '@finance/domain/value/return-decision';
import { ReturnFlag } from '@finance/domain/value/return-flags';

/** Where a return part stands (area 7): waiting for a decision, decided, or not decidable yet, its invoice being from before the start date or not found. */
export const RETURN_STATUSES = [
  'undecided',
  'decided',
  'before-start',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

/** Why an undecided part can't be decided now (design §5.2). */
export const RETURN_BLOCKS = [
  'invoice-not-converted',
  'invoice-without-terms',
  'bounced-cheque',
  'no-detail-code',
  'customer-mismatch',
] as const;
export type ReturnBlock = (typeof RETURN_BLOCKS)[number];

/** A document a return names; its number `null` when the sales data no longer gives it. */
export interface NumberedReference {
  readonly reference: string;
  readonly number: string | null;
}

/** A sales return as a history entry or a settlement names it; the numbers `null` when the sales data no longer holds it. */
export interface SalesReturnReference extends NumberedReference {
  readonly invoice: NumberedReference;
}

/** What deciding the part would do as proposed (design §5.3), in Rial. */
export interface ReturnProposalReading {
  readonly reduction: bigint;
  readonly credit: bigint;
  /** Its pro-forma is approved: goods may go back into its forecast. */
  readonly mayForecast: boolean;
  /** `null` for an invoice settled by its own terms. */
  readonly proformaVersion: number | null;
  /** Every obligation of the invoice still owing, the latest due first, 0 where nothing is proposed. */
  readonly rows: readonly {
    readonly obligationId: string;
    readonly title: string;
    readonly dueDate: CalendarDate;
    readonly stillOwed: bigint;
    readonly amount: bigint;
  }[];
}

/** The decision in force on a part. */
export interface ReturnDecisionReading {
  readonly id: string;
  readonly reduction: bigint;
  readonly credit: bigint;
  readonly forecast: ReturnForecast | null;
  /** The name as it stood. */
  readonly by: string;
  readonly at: Date;
  /** Its pro-forma's version now, for its undo; `null` for an invoice settled by its own terms. */
  readonly proformaVersion: number | null;
}

/** One return part on a customer's, a pro-forma's or an invoice's page (area 7). */
export interface ReturnPartReading {
  readonly reference: string;
  /** The sales data holds it now, from the start date on. */
  readonly inNosa: boolean;
  /** `null` when it does not, as the date and amount. */
  readonly number: string | null;
  readonly date: CalendarDate | null;
  readonly amount: bigint | null;
  readonly invoice: NumberedReference | null;
  readonly proforma: NumberedReference | null;
  /** Whose account decided it, else whose account would; `null` for a customer without a detail code. */
  readonly detailCode: string | null;
  readonly status: ReturnStatus;
  readonly flags: ReturnFlag[];
  /** `null` unless undecided and not decidable. */
  readonly blockedBy: ReturnBlock | null;
  /** `null` when blocked, or not undecided. */
  readonly proposal: ReturnProposalReading | null;
  readonly decision: ReturnDecisionReading | null;
}
