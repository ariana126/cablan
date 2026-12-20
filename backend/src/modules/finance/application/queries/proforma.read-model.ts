import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaFlag } from '@finance/domain/value/proforma-flags';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

/** A pro-forma as the list shows it: the sales data's facts and its status. */
export interface ProformaListItem {
  readonly proforma: ProformaSummary;
  readonly status: ProformaStatusName;
  readonly approvalDate: CalendarDate | null;
  /** As of today in Tehran, never stored. */
  readonly flags: ProformaFlag[];
}

/** One pro-forma's page: the list's item, the moves allowed now and its history. */
export interface ProformaDetail extends ProformaListItem {
  readonly allowedMoves: ProformaMoveName[];
  /** Newest first. */
  readonly history: ProformaMove[];
}
