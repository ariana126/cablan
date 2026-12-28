import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { OpeningObligationsRecorded } from '@finance/domain/events/opening-obligations-recorded.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  openingObligationsRecordedChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(OpeningObligationsRecorded)
export class OpeningObligationsRecordedAuditHandler implements DomainEventHandlerOf<OpeningObligationsRecorded> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: OpeningObligationsRecorded): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.OpeningObligationsRecorded,
      openingObligationsRecordedChanges(event),
      customerAccountSubject(event),
    );
  }
}
