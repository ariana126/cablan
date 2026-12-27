/** `adjustment` is an addition or deduction on the pro-forma: no goods. */
export const PROFORMA_LINE_KINDS = ['goods', 'adjustment'] as const;
export type ProformaLineKind = (typeof PROFORMA_LINE_KINDS)[number];

/**
 * One line of a pro-forma as the sales data holds it now — read live, never
 * stored. Money is in Rial. The line amounts add up to the pro-forma's final
 * amount.
 */
export interface ProformaLine {
  readonly kind: ProformaLineKind;
  /** `null` for an adjustment. */
  readonly goods: { readonly code: string; readonly name: string } | null;
  /** The goods' name, or the sales data's title of an adjustment. */
  readonly title: string;
  /** A decimal as a string, so it is never rounded; `null` for an adjustment. */
  readonly quantity: string | null;
  readonly unit: string | null;
  readonly unitPrice: bigint | null;
  readonly discount: bigint;
  readonly tax: bigint;
  readonly fare: bigint;
  /** The line's price − discount + tax + fare. */
  readonly amount: bigint;
}

export function proformaLinesTotal(lines: readonly ProformaLine[]): bigint {
  return lines.reduce((total, line) => total + line.amount, 0n);
}
