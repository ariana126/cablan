import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReturnDecided } from '@finance/domain/events/return-decided.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  returnDecidedChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReturnDecided)
export class ReturnDecidedAuditHandler implements DomainEventHandlerOf<ReturnDecided> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReturnDecided): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReturnDecided,
      returnDecidedChanges(event),
      customerAccountSubject(event),
    );
  }
}
