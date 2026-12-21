import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { AllocationUndone } from '@finance/domain/events/allocation-undone.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  allocationUndoneChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(AllocationUndone)
export class AllocationUndoneAuditHandler implements DomainEventHandlerOf<AllocationUndone> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: AllocationUndone): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.AllocationUndone,
      allocationUndoneChanges(event),
      customerAccountSubject(event),
    );
  }
}
