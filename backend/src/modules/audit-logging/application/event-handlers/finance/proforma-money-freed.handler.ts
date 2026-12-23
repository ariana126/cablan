import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ProformaMoneyFreed } from '@finance/domain/events/proforma-money-freed.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  proformaMoneyFreedChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ProformaMoneyFreed)
export class ProformaMoneyFreedAuditHandler implements DomainEventHandlerOf<ProformaMoneyFreed> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProformaMoneyFreed): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ProformaMoneyFreed,
      proformaMoneyFreedChanges(event),
      customerAccountSubject(event),
    );
  }
}
