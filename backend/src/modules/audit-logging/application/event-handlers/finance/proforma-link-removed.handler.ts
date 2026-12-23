import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaLinkRemoved } from '@finance/domain/events/proforma-link-removed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaLinkChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaLinkRemoved)
export class ProformaLinkRemovedAuditHandler implements DomainEventHandlerOf<ProformaLinkRemoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaLinkRemoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.LinkRemoved,
      proformaLinkChanges(event),
      proformaSubject(event),
    );
  }
}
