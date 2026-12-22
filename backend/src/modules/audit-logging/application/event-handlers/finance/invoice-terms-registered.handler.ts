import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { InvoiceTermsRegistered } from '@finance/domain/events/invoice-terms-registered.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { invoiceSubject } from './invoice-audit-lines';
import { termsChanges } from './settlement-audit-lines';

@DomainEventHandler(InvoiceTermsRegistered)
export class InvoiceTermsRegisteredAuditHandler implements DomainEventHandlerOf<InvoiceTermsRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: InvoiceTermsRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.SalesInvoice,
      event.reference,
      AuditAction.InvoiceTermsRegistered,
      termsChanges(event),
      invoiceSubject(event),
    );
  }
}
