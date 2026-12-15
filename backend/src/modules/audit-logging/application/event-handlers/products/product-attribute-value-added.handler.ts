import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductAttributeValueAdded } from '@products/domain/events/product-attribute-value-added.event';

import { changedLines } from './product-tree-audit-lines';

// An edit of its attribute: the field names which, as the entry itself says
// only its id.
@DomainEventHandler(ProductAttributeValueAdded)
export class ProductAttributeValueAddedAuditHandler implements DomainEventHandlerOf<ProductAttributeValueAdded> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeValueAdded): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Edited,
      changedLines([[`value:${event.attributeName}`, '', event.valueName]]),
    );
  }
}
