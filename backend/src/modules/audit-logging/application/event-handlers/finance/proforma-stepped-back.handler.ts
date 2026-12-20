import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaSteppedBack } from '@finance/domain/events/proforma-stepped-back.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaMoveChanges, proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ProformaSteppedBack)
export class ProformaSteppedBackAuditHandler implements DomainEventHandlerOf<ProformaSteppedBack> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaSteppedBack): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.ReturnedToPending,
      proformaMoveChanges(event),
      proformaSubject(event),
    );
  }
}
