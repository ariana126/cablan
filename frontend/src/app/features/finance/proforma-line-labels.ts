import { AppProformaLine } from '../../core/finance/proformas-gateway';
import { formatPersianNumber, toPersianDigits } from '../../core/i18n/persian-numerals';

/** A money column of «اقلام» that is shown only when some line uses it, in the table's order. */
export type AdjustmentColumn = 'discount' | 'tax' | 'fare';

const ADJUSTMENT_COLUMNS: readonly AdjustmentColumn[] = ['discount', 'tax', 'fare'];

/** What a line with nothing in a cell reads — the Gherkin's «-». */
export const NO_VALUE = '-';

export function shownAdjustmentColumns(lines: readonly AppProformaLine[]): AdjustmentColumn[] {
  return ADJUSTMENT_COLUMNS.filter((column) => lines.some((line) => line[column] !== 0));
}

/**
 * «۱۲٫۵ متر». The quantity is formatted as text, never as a `number`, which `Intl` would round to
 * three decimals.
 */
export function quantityText(line: AppProformaLine): string {
  if (line.quantity === null) {
    return NO_VALUE;
  }
  const [whole, fraction = ''] = line.quantity.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, '٬');
  const decimals = fraction.replace(/0+$/, '');
  const number = toPersianDigits(decimals ? `${grouped}٫${decimals}` : grouped);
  return line.unit ? `${number} ${line.unit}` : number;
}

export function lineMoneyText(value: number | null): string {
  return value === null || value === 0 ? NO_VALUE : formatPersianNumber(value);
}
