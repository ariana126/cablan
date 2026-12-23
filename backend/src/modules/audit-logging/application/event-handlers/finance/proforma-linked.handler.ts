import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaLinked } from '@finance/domain/events/proforma-linked.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaLinkChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaLinked)
export class ProformaLinkedAuditHandler implements DomainEventHandlerOf<ProformaLinked> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaLinked): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      event.kind === 'replacement'
        ? AuditAction.LinkedAsReplacement
        : AuditAction.LinkedAsAddOn,
      proformaLinkChanges(event),
      proformaSubject(event),
    );
  }
}
