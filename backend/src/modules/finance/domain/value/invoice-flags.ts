import { BOUNCED_CHEQUE_FLAGS, BouncedChequeFlag } from './account-flags';
import { InvoiceTerms } from './invoice-terms';
import { Obligation } from './obligation';
import { DOCUMENT_RETURN_FLAGS, DocumentReturnFlag } from './return-flags';
import { SettledObligations } from './settled-obligations';
import { UnlinkedInvoice } from './unlinked-invoice';

/** What needs follow-up on an invoice without a pro-forma (area 3b, design §5.6, then area 7's §5.5), in this order. */
export const INVOICE_FLAGS = [
  'invoice-mismatch',
  'customer-mismatch',
  'no-detail-code',
  ...BOUNCED_CHEQUE_FLAGS,
  ...DOCUMENT_RETURN_FLAGS,
] as const;
export type InvoiceFlag = (typeof INVOICE_FLAGS)[number];

/**
 * An invoice's flags, computed when read. `invoice` is what the sales data
 * holds now, `null` when it holds none from the start date on; `active` its
 * active obligations; `settled` what the accounts settled of them; `bounced`
 * the flags of the bounced cheques they were settled by; `returns` those of
 * its sales returns (area 7).
 *
 * - `invoice-mismatch`, only with terms in force: they no longer give the
 *   active obligations, in amount or due date, or no longer add up to the
 *   unlinked amount; or the invoice is gone, or has nothing unlinked;
 * - `customer-mismatch`: something was settled from another account than the
 *   customer's now — which an invoice that is gone has none of, as area 4
 *   reads a pro-forma that is gone;
 * - `no-detail-code`, with or without terms: nothing can be paid against it.
 */
export function invoiceTermsFlags(
  invoice: UnlinkedInvoice | null,
  terms: InvoiceTerms | null,
  active: readonly Obligation[],
  settled: SettledObligations,
  bounced: readonly BouncedChequeFlag[],
  returns: readonly DocumentReturnFlag[],
): InvoiceFlag[] {
  const holds: Record<InvoiceFlag, boolean> = {
    'invoice-mismatch': terms !== null && !stillGives(terms, invoice, active),
    'customer-mismatch': settled.fromAccountOtherThan(
      invoice?.customer?.detailCode ?? null,
    ),
    'no-detail-code': invoice !== null && invoice.customer === null,
    'bounced-cheque': bounced.includes('bounced-cheque'),
    'bounced-cheque-awaiting': bounced.includes('bounced-cheque-awaiting'),
    'undecided-return': returns.includes('undecided-return'),
    'return-mismatch': returns.includes('return-mismatch'),
  };
  return INVOICE_FLAGS.filter((flag) => holds[flag]);
}

/** The terms against `invoice` now come to exactly its unlinked part and to the active obligations. */
function stillGives(
  terms: InvoiceTerms,
  invoice: UnlinkedInvoice | null,
  active: readonly Obligation[],
): boolean {
  if (invoice === null || invoice.amount <= 0n) return false;
  const resolved = terms.resolve(invoice);
  const total = resolved.reduce((sum, term) => sum + term.amount, 0n);
  return (
    total === invoice.amount &&
    resolved.length === active.length &&
    resolved.every((term, position) => {
      const obligation = active.find((each) => each.termPosition === position);
      return (
        obligation !== undefined &&
        obligation.amount === term.amount &&
        obligation.dueDate.equals(term.dueDate)
      );
    })
  );
}
