import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReturnDecisionUndone } from '@finance/domain/events/return-decision-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  returnDecisionUndoneChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReturnDecisionUndone)
export class ReturnDecisionUndoneAuditHandler implements DomainEventHandlerOf<ReturnDecisionUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReturnDecisionUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReturnDecisionUndone,
      returnDecisionUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
