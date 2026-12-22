/**
 * What pro-formas already owe of an invoice (area 3b, design §5.4: never
 * owed twice), across every pro-forma it was converted on.
 */
export abstract class InvoiceConversionReader {
  /**
   * The active conversions' amounts of this invoice added up, in Rial, on
   * any pro-forma; 0 when none. Read on the write's transaction, so a write
   * holding the invoice's lock sees every conversion committed before it.
   */
  abstract activeAmountOf(invoiceReference: string): Promise<bigint>;
}
