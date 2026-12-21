import { ReceiptAmounts } from './account-amounts';
import { ActiveSettlement } from './settled-obligations';

/** What needs follow-up on a receipt (area 4, design §5.6), in this order. */
export const RECEIPT_FLAGS = ['cheque-mismatch', 'receipt-mismatch'] as const;
export type ReceiptFlag = (typeof RECEIPT_FLAGS)[number];

/** What needs follow-up on a customer's account (area 4, design §5.6), in this order. */
export const CUSTOMER_ACCOUNT_FLAGS = [
  'unallocated-receipt',
  'cheque-mismatch',
  'receipt-mismatch',
  'customer-mismatch',
] as const;
export type CustomerAccountFlag = (typeof CUSTOMER_ACCOUNT_FLAGS)[number];

/** What the receipt flags read of a receipt the sales data holds as the customer's, from the start date on. */
export interface HeldReceipt {
  readonly amount: bigint;
  readonly chequeMismatch: boolean;
}

/**
 * A receipt's flags (design §5.6), computed when read: `cheque-mismatch` on
 * a line kept because its voucher's cheque lines and cheques differ;
 * `receipt-mismatch` when something is allocated or moved to credit from it
 * and the sales data no longer holds it as the customer's from the start
 * date on (`held` `null` — gone, re-dated or moved), or holds it for less
 * than is used.
 */
export function receiptFlags(
  held: HeldReceipt | null,
  amounts: ReceiptAmounts,
): ReceiptFlag[] {
  const flags: ReceiptFlag[] = [];
  if (held?.chequeMismatch) flags.push('cheque-mismatch');
  const used = amounts.allocated + amounts.toCredit;
  if (used > 0n && (held === null || held.amount < used)) {
    flags.push('receipt-mismatch');
  }
  return flags;
}

/** Which of an account's flags hold. */
export interface AccountFlagFacts {
  /** A receipt the sales data holds as the customer's, not set aside, has something unallocated. */
  readonly unallocatedReceipt: boolean;
  readonly chequeMismatch: boolean;
  readonly receiptMismatch: boolean;
  /** A pro-forma settled from an account other than its customer's now concerns this account (either side). */
  readonly customerMismatch: boolean;
}

/** An account's flags (design §5.6) in the contract's order. */
export function accountFlags(facts: AccountFlagFacts): CustomerAccountFlag[] {
  const holds: Record<CustomerAccountFlag, boolean> = {
    'unallocated-receipt': facts.unallocatedReceipt,
    'cheque-mismatch': facts.chequeMismatch,
    'receipt-mismatch': facts.receiptMismatch,
    'customer-mismatch': facts.customerMismatch,
  };
  return CUSTOMER_ACCOUNT_FLAGS.filter((flag) => holds[flag]);
}

/**
 * Design §5.6's `customer-mismatch` for the account of `detailCode`: an
 * active settlement on a pro-forma whose customer now (`customerOf`, `null`
 * for none) is not the account it came from — this account's settlement on
 * a pro-forma now another's, or another account's on one of this customer's.
 * The flag shows on both accounts.
 */
export function customerMismatch(
  detailCode: string,
  settlements: readonly ActiveSettlement[],
  customerOf: (proformaReference: string) => string | null,
): boolean {
  return settlements.some((settlement) => {
    const now = customerOf(settlement.proformaReference);
    return (
      settlement.accountDetailCode !== now &&
      (settlement.accountDetailCode === detailCode || now === detailCode)
    );
  });
}
