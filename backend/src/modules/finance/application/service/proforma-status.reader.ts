import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { ConvertedInvoiceStanding } from '@finance/domain/value/proforma-flags';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';

/**
 * A record as the list needs it: its current status, and what its
 * settlement flags are computed from against the final amount now — the
 * terms (`null` while none), the schedule and the active obligations' total
 * — and (area 3) what its invoice flags read of its active conversions.
 */
export interface ProformaStatusRow {
  readonly reference: string;
  readonly status: ProformaStatusName;
  /** Bumped by every write on the record. */
  readonly version: number;
  readonly approvalDate: CalendarDate | null;
  readonly terms: SettlementTerms | null;
  readonly deliveries: DeliverySchedule;
  /** In Rial; 0 when none is active. */
  readonly activeObligationsTotal: bigint;
  /** In Rial: the active conversions' surplus (area 3); 0 when none. */
  readonly activeConversionSurplus: bigint;
  /** In Rial: what return decisions in force put back into forecast (area 7); 0 when none. */
  readonly returnedTotal: bigint;
  /** The active conversions' invoices and amounts, for the invoice flags (area 3). */
  readonly activeConversions: readonly ConvertedInvoiceStanding[];
}

/**
 * The read side of the status records: every record in one read, for the
 * list to match by reference. A record whose pro-forma left the sales data
 * is answered too, and simply never matched.
 */
export abstract class ProformaStatusReader {
  abstract currentStatuses(): Promise<ProformaStatusRow[]>;
}
