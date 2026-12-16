import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { AuditSnapshot } from '@audit-logging/application/service/audit-snapshot';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { TemporaryProductRegistered } from '@products/domain/events/temporary-product-registered.event';

@DomainEventHandler(TemporaryProductRegistered)
export class TemporaryProductRegisteredAuditHandler implements DomainEventHandlerOf<TemporaryProductRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: TemporaryProductRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.RegisteredTemporarily,
      AuditSnapshot.of({
        name: event.name,
        code: event.code,
        fullName: event.fullName,
        fullCode: event.fullCode,
      }).asRegistration(),
    );
  }
}
