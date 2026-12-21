import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaDeliveriesChanged } from '@finance/domain/events/proforma-deliveries-changed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaSubject } from './proforma-audit-lines';
import { deliveriesChanges } from './settlement-audit-lines';

@DomainEventHandler(ProformaDeliveriesChanged)
export class ProformaDeliveriesChangedAuditHandler implements DomainEventHandlerOf<ProformaDeliveriesChanged> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaDeliveriesChanged): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.DeliveriesChanged,
      deliveriesChanges(event),
      proformaSubject(event),
    );
  }
}
