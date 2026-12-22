import { AuditSubject } from '@audit-logging/application/service/audit-log.repository';
import { InvoiceTermsEvent } from '@finance/domain/events/invoice-terms-event';

/** «فاکتور <number>», with the reference in place of a number the sales data no longer has (area 3b). */
export function invoiceSubject(
  event: Pick<InvoiceTermsEvent, 'reference' | 'number'>,
): AuditSubject {
  return {
    field: 'salesInvoice',
    value: `فاکتور ${event.number ?? event.reference}`,
  };
}
