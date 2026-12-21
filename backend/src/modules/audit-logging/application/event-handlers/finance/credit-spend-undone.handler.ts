import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { CreditSpendUndone } from '@finance/domain/events/credit-spend-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  creditSpendUndoneChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(CreditSpendUndone)
export class CreditSpendUndoneAuditHandler implements DomainEventHandlerOf<CreditSpendUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: CreditSpendUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.CreditSpendUndone,
      creditSpendUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
