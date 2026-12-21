import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReceiptSetAside } from '@finance/domain/events/receipt-set-aside.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  receiptSetAsideChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReceiptSetAside)
export class ReceiptSetAsideAuditHandler implements DomainEventHandlerOf<ReceiptSetAside> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReceiptSetAside): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReceiptSetAside,
      receiptSetAsideChanges(event),
      customerAccountSubject(event),
    );
  }
}
