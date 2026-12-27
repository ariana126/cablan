import { ProformaLine } from '@finance/domain/value/proforma-line';

import { ProformaLineRow, ProformaLinesRow } from './proforma-lines.sql';
import { textOrNull } from './text-or-null';

/** `prtr_TransKind` of an addition or deduction: the only kind without goods. */
const ADDITION_OR_DEDUCTION = 2;

/**
 * The lines `PROFORMA_LINES_SQL` answered: `null` when it found no pro-forma.
 * Throws, naming the line, on one that finance cannot read.
 */
export function toProformaLines(
  rows: readonly ProformaLinesRow[],
): ProformaLine[] | null {
  if (rows.length === 0) return null;
  return rows.flatMap((row) => (row.lineKey === null ? [] : [toLine(row)]));
}

function toLine(row: ProformaLineRow): ProformaLine {
  try {
    return {
      ...subjectOf(row),
      discount: BigInt(row.discount),
      tax: BigInt(row.tax),
      fare: BigInt(row.fare),
      amount: BigInt(row.amount),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`line ${row.lineKey}: ${reason}`);
  }
}

/** What the line is of: goods with their quantity and price, or a title alone. */
function subjectOf(
  row: ProformaLineRow,
): Omit<ProformaLine, 'discount' | 'tax' | 'fare' | 'amount'> {
  if (row.transKind === ADDITION_OR_DEDUCTION) {
    const title = textOrNull(row.ruleName);
    if (title === null) throw new Error('no title (sadr_Name)');
    return {
      kind: 'adjustment',
      goods: null,
      title,
      quantity: null,
      unit: null,
      unitPrice: null,
    };
  }
  const code = textOrNull(row.goodsCode);
  const name = textOrNull(row.goodsName);
  if (code === null || name === null) {
    throw new Error('no goods (mat_Code, mat_Name)');
  }
  return {
    kind: 'goods',
    goods: { code, name },
    title: name,
    quantity: row.quantity === null ? null : plainDecimal(row.quantity),
    unit: textOrNull(row.unit),
    unitPrice: row.unitPrice === null ? null : BigInt(row.unitPrice),
  };
}

/** `1000.0000` as `1000`, `12.5000` as `12.5`: the SQL gives four decimals at most. */
function plainDecimal(value: string): string {
  const [whole, fraction = ''] = value.split('.');
  const decimals = fraction.replace(/0{1,4}$/, '');
  return decimals === '' ? whole : `${whole}.${decimals}`;
}
