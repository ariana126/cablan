import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { OpeningCreditSet } from '@finance/domain/events/opening-credit-set.event';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';

import {
  customerAccountSubject,
  openingCreditSetChanges,
} from './customer-account-audit-lines';

@DomainEventHandler(OpeningCreditSet)
export class OpeningCreditSetAuditHandler implements DomainEventHandlerOf<OpeningCreditSet> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: OpeningCreditSet): Promise<void> {
    await this.projector.project(
      AuditRecordType.CustomerAccount,
      event.detailCode,
      AuditAction.OpeningCreditSet,
      openingCreditSetChanges(event),
      customerAccountSubject(event),
    );
  }
}
