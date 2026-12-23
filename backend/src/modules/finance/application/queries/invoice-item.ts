import { stillOwed } from '@finance/domain/value/account-amounts';
import { invoiceTermsFlags } from '@finance/domain/value/invoice-flags';
import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { Obligation } from '@finance/domain/value/obligation';
import { bouncedChequeFlags } from '@finance/domain/value/proforma-flags';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { DocumentReturnFlag } from '@finance/domain/value/return-flags';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import { InvoiceListItem } from './invoice.read-model';

/** What an invoice's agreement holds, read or stored: none for an invoice nobody entered terms for. */
export interface InvoiceAgreementFacts {
  readonly terms: InvoiceTerms | null;
  readonly obligations: readonly Obligation[];
}

/**
 * One invoice as the list and its page read it (area 3b): `invoice` as the
 * sales data holds it now (from the start date on, else `null`), its
 * agreement, what is settled of it, the receipts that settled it,
 * and the flags of its sales returns (area 7).
 */
export function invoiceItem(
  reference: string,
  invoice: UnlinkedInvoice | null,
  { terms, obligations }: InvoiceAgreementFacts,
  settled: SettledObligations,
  receipts: readonly Receipt[],
  returns: readonly DocumentReturnFlag[],
): InvoiceListItem {
  const active = obligations.filter((obligation) => obligation.isActive());
  const bounced = bouncedChequeFlags(settled.list(), (receiptReference) =>
    bounceOf(
      receipts.find((receipt) => receipt.reference === receiptReference) ??
        null,
    ),
  );
  return {
    reference,
    invoice,
    status: terms === null ? 'without-terms' : 'with-terms',
    stillOwed:
      terms === null
        ? null
        : active
            .map((obligation) =>
              stillOwed(
                obligation.amount,
                settled.settledOn(obligation.id.asString()),
              ),
            )
            .reduce((total, amount) => total + amount, 0n),
    flags: invoiceTermsFlags(invoice, terms, active, settled, bounced, returns),
  };
}
