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
import { ProductAttributeDeleted } from '@products/domain/events/product-attribute-deleted.event';

import { listed } from './product-tree-audit-lines';

@DomainEventHandler(ProductAttributeDeleted)
export class ProductAttributeDeletedAuditHandler implements DomainEventHandlerOf<ProductAttributeDeleted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeDeleted): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Deleted,
      AuditSnapshot.of({
        name: event.name,
        values: listed(event.valueNames),
      }).asDeletion(),
    );
  }
}
