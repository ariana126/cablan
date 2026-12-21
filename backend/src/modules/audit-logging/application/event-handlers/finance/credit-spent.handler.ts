import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { CreditSpent } from '@finance/domain/events/credit-spent.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  creditSpentChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(CreditSpent)
export class CreditSpentAuditHandler implements DomainEventHandlerOf<CreditSpent> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: CreditSpent): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.CreditSpent,
      creditSpentChanges(event),
      customerAccountSubject(event),
    );
  }
}
