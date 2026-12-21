import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { InvoiceConverted } from '@finance/domain/events/invoice-converted.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { invoiceConvertedChanges } from './conversion-audit-lines';
import { proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(InvoiceConverted)
export class InvoiceConvertedAuditHandler implements DomainEventHandlerOf<InvoiceConverted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: InvoiceConverted): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.InvoiceConverted,
      invoiceConvertedChanges(event),
      proformaSubject(event),
    );
  }
}
