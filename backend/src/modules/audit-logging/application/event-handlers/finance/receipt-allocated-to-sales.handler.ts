import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReceiptAllocatedToSales } from '@finance/domain/events/receipt-allocated-to-sales.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  receiptAllocatedToSalesChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReceiptAllocatedToSales)
export class ReceiptAllocatedToSalesAuditHandler implements DomainEventHandlerOf<ReceiptAllocatedToSales> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReceiptAllocatedToSales): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReceiptAllocatedToSales,
      receiptAllocatedToSalesChanges(event),
      customerAccountSubject(event),
    );
  }
}
