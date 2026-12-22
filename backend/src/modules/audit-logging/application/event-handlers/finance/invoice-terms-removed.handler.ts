import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { InvoiceTermsRemoved } from '@finance/domain/events/invoice-terms-removed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { invoiceSubject } from './invoice-audit-lines';

@DomainEventHandler(InvoiceTermsRemoved)
export class InvoiceTermsRemovedAuditHandler implements DomainEventHandlerOf<InvoiceTermsRemoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: InvoiceTermsRemoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.SalesInvoice,
      event.reference,
      AuditAction.InvoiceTermsRemoved,
      [{ field: 'reason', previousValue: '', newValue: event.reason ?? '' }],
      invoiceSubject(event),
    );
  }
}
