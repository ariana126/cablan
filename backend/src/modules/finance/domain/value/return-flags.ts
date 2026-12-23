import { FinanceStartDate } from './finance-start-date.vo';
import { ReturnDecisionView } from './return-decision';
import { ReturnPart } from './return-part';

/** What needs follow-up on a sales return (area 7, design §5.5), in this order. */
export const RETURN_FLAGS = [
  'undecided-return',
  'return-mismatch',
  'return-before-start',
] as const;
export type ReturnFlag = (typeof RETURN_FLAGS)[number];

/** Those a pro-forma and an invoice show too: nobody can decide a return of an invoice from before the start, so only the customer's account says so. */
export const DOCUMENT_RETURN_FLAGS = [
  'undecided-return',
  'return-mismatch',
] as const satisfies readonly ReturnFlag[];
export type DocumentReturnFlag = (typeof DOCUMENT_RETURN_FLAGS)[number];

/** A document's flags of its returns' `raised`, each once, in the contract's order. */
export function documentReturnFlags(
  raised: readonly ReturnFlag[],
): DocumentReturnFlag[] {
  return DOCUMENT_RETURN_FLAGS.filter((flag) => raised.includes(flag));
}

/**
 * The flags of a return part and the decision in force on it, computed when
 * read (design §5.5). With no decision: `return-before-start` when its
 * invoice is dated before the start date or was not found (T8), else
 * `undecided-return`. With one: `return-mismatch` when the sales data no
 * longer holds the part from the start date on (`part` `null`, or
 * re-dated), or gives it another amount or customer; or when it gave credit
 * and the invoice's obligations owe money again (`invoiceOwes`, in Rial) —
 * unpaid obligations come first (T4), so that credit should have reduced them.
 */
export function returnPartFlags(
  part: ReturnPart | null,
  decision: ReturnDecisionView | null,
  start: FinanceStartDate,
  invoiceOwes: bigint,
): ReturnFlag[] {
  if (decision === null) {
    if (part === null) return [];
    return part.invoice === null || !start.includes(part.invoice.date)
      ? ['return-before-start']
      : ['undecided-return'];
  }
  const mismatched =
    part === null ||
    !start.includes(part.date) ||
    part.amount !== decision.amount ||
    part.customer?.detailCode !== decision.detailCode ||
    (decision.credit > 0n && invoiceOwes > 0n);
  return mismatched ? ['return-mismatch'] : [];
}
