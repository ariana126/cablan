import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReceiptAllocated } from '@finance/domain/events/receipt-allocated.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  receiptAllocatedChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReceiptAllocated)
export class ReceiptAllocatedAuditHandler implements DomainEventHandlerOf<ReceiptAllocated> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReceiptAllocated): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReceiptAllocated,
      receiptAllocatedChanges(event),
      customerAccountSubject(event),
    );
  }
}
