import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductAttributeValueRenamed } from '@products/domain/events/product-attribute-value-renamed.event';

import { changedLines } from './product-tree-audit-lines';

// An edit of its attribute: the field names which, as the entry itself says
// only its id.
// The products it renames get entries of their own (`ProductFullNameChanged`).
@DomainEventHandler(ProductAttributeValueRenamed)
export class ProductAttributeValueRenamedAuditHandler implements DomainEventHandlerOf<ProductAttributeValueRenamed> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeValueRenamed): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Edited,
      changedLines([
        [`value:${event.attributeName}`, event.previousName, event.newName],
      ]),
    );
  }
}
