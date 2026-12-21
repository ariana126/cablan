import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Delivery } from '@finance/domain/value/delivery-schedule';
import { Obligation } from '@finance/domain/value/obligation';
import { ProformaFlag } from '@finance/domain/value/proforma-flags';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { ResolvedSettlement } from '@finance/domain/value/settlement-terms';

/** A pro-forma as the list shows it: the sales data's facts and its status. */
export interface ProformaListItem {
  readonly proforma: ProformaSummary;
  readonly status: ProformaStatusName;
  readonly approvalDate: CalendarDate | null;
  /** As of today in Tehran and the final amount now, never stored. */
  readonly flags: ProformaFlag[];
}

/**
 * One pro-forma's page: the list's item, the moves allowed now, its history,
 * and (area 2) its record's version, its terms against the final amount now
 * (`null` while none were saved), its deliveries by number and its
 * obligations in reading order. Nosa's payment terms ride on `proforma`.
 */
export interface ProformaDetail extends ProformaListItem {
  readonly allowedMoves: ProformaMoveName[];
  /** Newest first. */
  readonly history: ProformaMove[];
  readonly version: number;
  readonly settlement: ResolvedSettlement | null;
  readonly deliveries: readonly Delivery[];
  readonly obligations: readonly Obligation[];
}
