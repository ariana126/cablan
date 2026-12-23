import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import {
  invoiceObligationTitle,
  obligationTitle,
} from '@finance/domain/value/obligation';
import { ReturnDocument } from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';

/** The document a return part's invoice owes through (area 7): the part's pro-forma, or the invoice's own terms; `null` for a part whose invoice was not found. */
export function sourceOfReturn({
  invoice,
  proforma,
}: ReturnPart): ObligationSource | null {
  if (invoice === null) return null;
  return proforma === null
    ? { document: 'invoice', reference: invoice.reference }
    : { document: 'proforma', reference: proforma.reference };
}

/** The active obligations a return can reduce: its invoice's on the pro-forma. `null` while the invoice is not converted there, or the pro-forma is neither approved nor closed (design §5.2). */
export function returnableOnProforma(
  record: ProformaStatus | null,
  invoice: NonNullable<ReturnPart['invoice']>,
): ReturnDocument['obligations'] | null {
  if (
    record === null ||
    !['approved', 'closed'].includes(record.status()) ||
    !record.isConverted(invoice.reference)
  ) {
    return null;
  }
  return record
    .obligations()
    .filter(
      (obligation) =>
        obligation.isActive() &&
        record.invoiceOf(obligation) === invoice.reference,
    )
    .map((obligation) => ({
      obligationId: obligation.id.asString(),
      title: obligationTitle(obligation.termTitle, invoice.number),
      amount: obligation.amount,
    }));
}

/** The same through the invoice's own terms; `null` while none are in force. */
export function returnableOnInvoice(
  agreement: InvoiceAgreement | null,
  invoice: NonNullable<ReturnPart['invoice']>,
): ReturnDocument['obligations'] | null {
  if (agreement === null || agreement.terms() === null) return null;
  return agreement
    .obligations()
    .filter((obligation) => obligation.isActive())
    .map((obligation) => ({
      obligationId: obligation.id.asString(),
      title: invoiceObligationTitle(obligation.termTitle, invoice),
      amount: obligation.amount,
    }));
}
