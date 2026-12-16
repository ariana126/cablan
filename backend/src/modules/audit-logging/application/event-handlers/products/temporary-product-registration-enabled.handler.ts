import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { TemporaryProductRegistrationEnabled } from '@products/domain/events/temporary-product-registration-enabled.event';

@DomainEventHandler(TemporaryProductRegistrationEnabled)
export class TemporaryProductRegistrationEnabledAuditHandler implements DomainEventHandlerOf<TemporaryProductRegistrationEnabled> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: TemporaryProductRegistrationEnabled): Promise<void> {
    await this.projector.project(
      AuditRecordType.TemporaryProductRegistration,
      event.registrationId,
      AuditAction.Activated,
    );
  }
}
