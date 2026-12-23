import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReleaseUndone } from '@finance/domain/events/release-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  releaseUndoneChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReleaseUndone)
export class ReleaseUndoneAuditHandler implements DomainEventHandlerOf<ReleaseUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReleaseUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReleaseUndone,
      releaseUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
