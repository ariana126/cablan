import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaTermsRegistered } from '@finance/domain/events/proforma-terms-registered.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import { proformaSubject } from './proforma-audit-lines';
import { termsChanges } from './settlement-audit-lines';

@DomainEventHandler(ProformaTermsRegistered)
export class ProformaTermsRegisteredAuditHandler implements DomainEventHandlerOf<ProformaTermsRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaTermsRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.Proforma,
      event.reference,
      AuditAction.TermsRegistered,
      termsChanges(event),
      proformaSubject(event),
    );
  }
}
