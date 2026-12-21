/**
 * A receipt as a customer account's event carries it, as it stood at the
 * write: its reference, its label (the contract's "Receipt label") and the
 * sales data's description (`null` for a split cheque, none, or a receipt
 * the sales data no longer holds).
 */
export interface ReceiptSnapshot {
  readonly reference: string;
  readonly label: string;
  readonly description: string | null;
}

/**
 * An obligation as a customer account's event carries it, as it stood: its
 * pro-forma's reference and number (`null` when the sales data no longer
 * holds the pro-forma) and its title (the contract's "Obligation title").
 */
export interface ObligationSnapshot {
  readonly proformaReference: string;
  readonly proformaNumber: string | null;
  readonly title: string;
}

/** One row of an allocation or a credit spend: the obligation and the amount, as decimal Rial text. */
export interface SettledAmountSnapshot extends ObligationSnapshot {
  readonly amount: string;
}
