import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { InvoiceTermsChanged } from '@finance/domain/events/invoice-terms-changed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { invoiceSubject } from './invoice-audit-lines';
import { termsChanges } from './settlement-audit-lines';

@DomainEventHandler(InvoiceTermsChanged)
export class InvoiceTermsChangedAuditHandler implements DomainEventHandlerOf<InvoiceTermsChanged> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: InvoiceTermsChanged): Promise<void> {
    await this.projector.project(
      AuditRecordType.SalesInvoice,
      event.reference,
      AuditAction.InvoiceTermsChanged,
      termsChanges(event),
      invoiceSubject(event),
    );
  }
}
