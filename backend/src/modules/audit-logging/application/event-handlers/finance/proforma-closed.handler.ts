import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaClosed } from '@finance/domain/events/proforma-closed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaMoveChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaClosed)
export class ProformaClosedAuditHandler implements DomainEventHandlerOf<ProformaClosed> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaClosed): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.Closed,
      proformaMoveChanges(event),
      proformaSubject(event),
    );
  }
}
