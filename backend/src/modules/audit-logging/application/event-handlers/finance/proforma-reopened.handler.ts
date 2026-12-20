import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaReopened } from '@finance/domain/events/proforma-reopened.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaMoveChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaReopened)
export class ProformaReopenedAuditHandler implements DomainEventHandlerOf<ProformaReopened> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaReopened): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.Reopened,
      proformaMoveChanges(event),
      proformaSubject(event),
    );
  }
}
