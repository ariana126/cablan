import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ConversionUndone } from '@finance/domain/events/conversion-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { conversionUndoneChanges } from './conversion-audit-lines';
import { proformaSubject } from './proforma-audit-lines';

@DomainEventHandler(ConversionUndone)
export class ConversionUndoneAuditHandler implements DomainEventHandlerOf<ConversionUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ConversionUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.ConversionUndone,
      conversionUndoneChanges(event),
      proformaSubject(event),
    );
  }
}
