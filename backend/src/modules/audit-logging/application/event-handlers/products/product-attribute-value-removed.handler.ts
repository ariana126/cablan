import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductAttributeValueRemoved } from '@products/domain/events/product-attribute-value-removed.event';

import { changedLines } from './product-tree-audit-lines';

// An edit of its attribute: the field names which, as the entry itself says
// only its id.
@DomainEventHandler(ProductAttributeValueRemoved)
export class ProductAttributeValueRemovedAuditHandler implements DomainEventHandlerOf<ProductAttributeValueRemoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeValueRemoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Edited,
      changedLines([[`value:${event.attributeName}`, event.valueName, '']]),
    );
  }
}
