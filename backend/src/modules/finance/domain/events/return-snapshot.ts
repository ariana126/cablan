/**
 * A return part as a customer account's event carries it, as it stood at the
 * write: its reference, and the return's and invoice's numbers (`null` when
 * the sales data no longer holds the part).
 */
export interface ReturnSnapshot {
  readonly reference: string;
  readonly number: string | null;
  readonly invoiceReference: string;
  readonly invoiceNumber: string | null;
}
