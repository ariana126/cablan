import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { CreditMoveUndone } from '@finance/domain/events/credit-move-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  creditMoveUndoneChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(CreditMoveUndone)
export class CreditMoveUndoneAuditHandler implements DomainEventHandlerOf<CreditMoveUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: CreditMoveUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.CreditMoveUndone,
      creditMoveUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
