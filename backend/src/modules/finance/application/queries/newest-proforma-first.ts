import { ProformaSummary } from '@finance/domain/value/proforma-summary';

/** The order every list of pro-formas is in: by date, then by number, both descending. */
export function newestProformaFirst(
  left: ProformaSummary,
  right: ProformaSummary,
): number {
  if (left.date.isAfter(right.date)) return -1;
  if (left.date.isBefore(right.date)) return 1;
  return right.number.localeCompare(left.number, 'en', { numeric: true });
}
