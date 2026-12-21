import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaDeliveriesRegistered } from '@finance/domain/events/proforma-deliveries-registered.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaSubject } from './proforma-audit-lines';
import { deliveriesChanges } from './settlement-audit-lines';

@DomainEventHandler(ProformaDeliveriesRegistered)
export class ProformaDeliveriesRegisteredAuditHandler implements DomainEventHandlerOf<ProformaDeliveriesRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaDeliveriesRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.DeliveriesRegistered,
      deliveriesChanges(event),
      proformaSubject(event),
    );
  }
}
