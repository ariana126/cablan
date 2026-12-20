import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaMoveChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaApproved)
export class ProformaApprovedAuditHandler implements DomainEventHandlerOf<ProformaApproved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaApproved): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.Approved,
      proformaMoveChanges(event),
      proformaSubject(event),
    );
  }
}
