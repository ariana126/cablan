import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { OpeningObligationUndone } from '@finance/domain/events/opening-obligation-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  openingObligationUndoneChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(OpeningObligationUndone)
export class OpeningObligationUndoneAuditHandler implements DomainEventHandlerOf<OpeningObligationUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: OpeningObligationUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.OpeningObligationUndone,
      openingObligationUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
