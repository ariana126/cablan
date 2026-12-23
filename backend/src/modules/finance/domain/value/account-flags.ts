import { ObligationSource, ReceiptAmounts } from './account-amounts';
import { ChequeBounce } from './cheque-standing';
import { RETURN_FLAGS, ReturnFlag } from './return-flags';
import { ActiveSettlement } from './settled-obligations';

/** What a bounced cheque something is used of needs (area 5, design §5.3): a decision, or its collection. */
export const BOUNCED_CHEQUE_FLAGS = [
  'bounced-cheque',
  'bounced-cheque-awaiting',
] as const;
export type BouncedChequeFlag = (typeof BOUNCED_CHEQUE_FLAGS)[number];

/** What needs follow-up on a receipt (area 4, design §5.6, then area 5's §5.3), in this order. */
export const RECEIPT_FLAGS = [
  'cheque-mismatch',
  'receipt-mismatch',
  ...BOUNCED_CHEQUE_FLAGS,
] as const;
export type ReceiptFlag = (typeof RECEIPT_FLAGS)[number];

/** What needs follow-up on a customer's account (area 4, design §5.6, then area 5's §5.3, then area 7's §5.5), in this order. */
export const CUSTOMER_ACCOUNT_FLAGS = [
  'unallocated-receipt',
  'cheque-mismatch',
  'receipt-mismatch',
  'customer-mismatch',
  ...BOUNCED_CHEQUE_FLAGS,
  ...RETURN_FLAGS,
] as const;
export type CustomerAccountFlag = (typeof CUSTOMER_ACCOUNT_FLAGS)[number];

/** What the receipt flags read of a receipt the sales data holds as the customer's, from the start date on. */
export interface HeldReceipt {
  readonly amount: bigint;
  readonly chequeMismatch: boolean;
}

/**
 * A cheque's flag (area 5, design §5.3): none without a bounce in force or
 * with nothing used of it (active allocations and moves to credit, in Rial),
 * else whether that very bounce is among those awaited — a wait for an
 * earlier one does not count.
 */
export function bouncedChequeFlag(
  bounce: ChequeBounce | null,
  used: bigint,
  awaitedBounces: readonly string[],
): BouncedChequeFlag | null {
  if (bounce === null || used === 0n) return null;
  return awaitedBounces.includes(bounce.reference)
    ? 'bounced-cheque-awaiting'
    : 'bounced-cheque';
}

/**
 * A receipt's flags (design §5.6), computed when read: `cheque-mismatch` on
 * a line kept because its voucher's cheque lines and cheques differ;
 * `receipt-mismatch` when something is allocated or moved to credit from it
 * and the sales data no longer holds it as the customer's from the start
 * date on (`held` `null` — gone, re-dated or moved), or holds it for less
 * than is used; then its bounced cheque's flag.
 */
export function receiptFlags(
  held: HeldReceipt | null,
  amounts: ReceiptAmounts,
  bouncedCheque: BouncedChequeFlag | null,
): ReceiptFlag[] {
  const flags: ReceiptFlag[] = [];
  if (held?.chequeMismatch) flags.push('cheque-mismatch');
  const used = amounts.allocated + amounts.toCredit;
  if (used > 0n && (held === null || held.amount < used)) {
    flags.push('receipt-mismatch');
  }
  if (bouncedCheque !== null) flags.push(bouncedCheque);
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
  /** The flags of its receipts' bounced cheques. */
  readonly bouncedCheques: readonly BouncedChequeFlag[];
  /** The flags of its sales returns (area 7). */
  readonly returns: readonly ReturnFlag[];
}

/** An account's flags (design §5.6) in the contract's order. */
export function accountFlags(facts: AccountFlagFacts): CustomerAccountFlag[] {
  const holds: Record<CustomerAccountFlag, boolean> = {
    'unallocated-receipt': facts.unallocatedReceipt,
    'cheque-mismatch': facts.chequeMismatch,
    'receipt-mismatch': facts.receiptMismatch,
    'customer-mismatch': facts.customerMismatch,
    'bounced-cheque': facts.bouncedCheques.includes('bounced-cheque'),
    'bounced-cheque-awaiting': facts.bouncedCheques.includes(
      'bounced-cheque-awaiting',
    ),
    'undecided-return': facts.returns.includes('undecided-return'),
    'return-mismatch': facts.returns.includes('return-mismatch'),
    'return-before-start': facts.returns.includes('return-before-start'),
  };
  return CUSTOMER_ACCOUNT_FLAGS.filter((flag) => holds[flag]);
}

/**
 * Design §5.6's `customer-mismatch` for the account of `detailCode`: an
 * active settlement on a document whose customer now (`customerOf`, `null`
 * for none) is not the account it came from — this account's settlement on
 * one now another's, or another account's on one of this customer's.
 * The flag shows on both accounts.
 */
export function customerMismatch(
  detailCode: string,
  settlements: readonly ActiveSettlement[],
  customerOf: (source: ObligationSource) => string | null,
): boolean {
  return settlements.some((settlement) => {
    const now = customerOf(settlement.source);
    return (
      settlement.accountDetailCode !== now &&
      (settlement.accountDetailCode === detailCode || now === detailCode)
    );
  });
}
