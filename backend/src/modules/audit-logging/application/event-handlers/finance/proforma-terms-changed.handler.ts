import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaTermsChanged } from '@finance/domain/events/proforma-terms-changed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaSubject } from './proforma-audit-lines';
import { termsChanges } from './settlement-audit-lines';

@DomainEventHandler(ProformaTermsChanged)
export class ProformaTermsChangedAuditHandler implements DomainEventHandlerOf<ProformaTermsChanged> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaTermsChanged): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.TermsChanged,
      termsChanges(event),
      proformaSubject(event),
    );
  }
}
