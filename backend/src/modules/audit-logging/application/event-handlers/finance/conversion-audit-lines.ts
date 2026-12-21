import { AuditChange } from '@audit-logging/application/service/audit-log.repository';
import { ConversionUndone } from '@finance/domain/events/conversion-undone.event';
import {
  ConvertedFirmSnapshot,
  ForecastShrinkSnapshot,
  InvoiceConverted,
} from '@finance/domain/events/invoice-converted.event';

import { jalaliDayOf } from './proforma-audit-lines';

const LINE_SEPARATOR = '؛ ';
const PART_SEPARATOR = '، ';

/**
 * A conversion's lines (area 3), values as they stood: `invoice` (its
 * number), `invoiceAmount`, `prepaymentShare`, `firmObligations` and
 * `forecastShrinks` (each left out when it has no row), `surplus` (only above
 * zero) and `reason` (only when given). Amounts grouped with «,», dates
 * Jalali, digits Latin.
 */
export function invoiceConvertedChanges(
  event: InvoiceConverted,
): AuditChange[] {
  return [
    added('invoice', event.invoiceNumber),
    added('invoiceAmount', rials(event.invoiceAmount)),
    added('prepaymentShare', rials(event.prepaymentShare)),
    ...(event.firm.length === 0
      ? []
      : [added('firmObligations', firmLine(event.firm))]),
    ...(event.shrinks.length === 0
      ? []
      : [added('forecastShrinks', shrinksLine(event.shrinks))]),
    ...(BigInt(event.surplus) > 0n
      ? [added('surplus', rials(event.surplus))]
      : []),
    ...(event.reason === null ? [] : [added('reason', event.reason)]),
  ];
}

/** An undo's lines: `invoice` (its number, or its reference when the sales data no longer holds it) and `reason`. */
export function conversionUndoneChanges(
  event: ConversionUndone,
): AuditChange[] {
  return [
    added('invoice', event.invoiceNumber ?? event.invoiceReference),
    added('reason', event.reason),
  ];
}

function added(field: string, newValue: string): AuditChange {
  return { field, previousValue: '', newValue };
}

/** Decimal Rial text grouped by thousands: «7,000,000». */
function rials(amount: string): string {
  return BigInt(amount).toLocaleString('en-US');
}

/** «<title>: <amount>، <Jalali date>» per firm obligation. */
function firmLine(firm: readonly ConvertedFirmSnapshot[]): string {
  return firm
    .map(
      (row) =>
        `${row.title}: ${rials(row.amount)}${PART_SEPARATOR}${jalaliDayOf(row.dueDate)}`,
    )
    .join(LINE_SEPARATOR);
}

/** «<title>: <from> → <to>، <Jalali remainder date>» per changed forecast. */
function shrinksLine(shrinks: readonly ForecastShrinkSnapshot[]): string {
  return shrinks
    .map(
      (row) =>
        `${row.title}: ${rials(row.from)} → ${rials(row.to)}${PART_SEPARATOR}${jalaliDayOf(row.remainderDueDate)}`,
    )
    .join(LINE_SEPARATOR);
}
