import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ReceiptBroughtBack } from '@finance/domain/events/receipt-brought-back.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  receiptBroughtBackChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(ReceiptBroughtBack)
export class ReceiptBroughtBackAuditHandler implements DomainEventHandlerOf<ReceiptBroughtBack> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ReceiptBroughtBack): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ReceiptBroughtBack,
      receiptBroughtBackChanges(event),
      customerAccountSubject(event),
    );
  }
}
