import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { MovedToCredit } from '@finance/domain/events/moved-to-credit.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  movedToCreditChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(MovedToCredit)
export class MovedToCreditAuditHandler implements DomainEventHandlerOf<MovedToCredit> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: MovedToCredit): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.MovedToCredit,
      movedToCreditChanges(event),
      customerAccountSubject(event),
    );
  }
}
