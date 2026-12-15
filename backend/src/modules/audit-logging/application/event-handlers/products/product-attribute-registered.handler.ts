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
import { ProductAttributeRegistered } from '@products/domain/events/product-attribute-registered.event';

@DomainEventHandler(ProductAttributeRegistered)
export class ProductAttributeRegisteredAuditHandler implements DomainEventHandlerOf<ProductAttributeRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Registered,
      AuditSnapshot.of({ name: event.name }).asRegistration(),
    );
  }
}
