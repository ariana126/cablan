import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { TemporaryProductRegistrationDisabled } from '@products/domain/events/temporary-product-registration-disabled.event';

@DomainEventHandler(TemporaryProductRegistrationDisabled)
export class TemporaryProductRegistrationDisabledAuditHandler implements DomainEventHandlerOf<TemporaryProductRegistrationDisabled> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: TemporaryProductRegistrationDisabled): Promise<void> {
    await this.projector.project(
      AuditRecordType.TemporaryProductRegistration,
      event.registrationId,
      AuditAction.Deactivated,
    );
  }
}
