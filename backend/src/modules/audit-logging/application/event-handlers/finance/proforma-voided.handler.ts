import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaMoveChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaVoided)
export class ProformaVoidedAuditHandler implements DomainEventHandlerOf<ProformaVoided> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaVoided): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.Voided,
      proformaMoveChanges(event),
      proformaSubject(event),
    );
  }
}
