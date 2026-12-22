import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ChequeReturnedToUnpaid } from '@finance/domain/events/cheque-returned-to-unpaid.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  chequeReturnedToUnpaidChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(ChequeReturnedToUnpaid)
export class ChequeReturnedToUnpaidAuditHandler implements DomainEventHandlerOf<ChequeReturnedToUnpaid> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ChequeReturnedToUnpaid): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ChequeReturnedToUnpaid,
      chequeReturnedToUnpaidChanges(event),
      customerAccountSubject(event),
    );
  }
}
