import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { ChequeAwaitingCollection } from '@finance/domain/events/cheque-awaiting-collection.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  chequeAwaitingCollectionChanges,
  customerAccountSubject,
} from './customer-account-audit-lines';

@DomainEventHandler(ChequeAwaitingCollection)
export class ChequeAwaitingCollectionAuditHandler implements DomainEventHandlerOf<ChequeAwaitingCollection> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ChequeAwaitingCollection): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.ChequeAwaitingCollection,
      chequeAwaitingCollectionChanges(event),
      customerAccountSubject(event),
    );
  }
}
