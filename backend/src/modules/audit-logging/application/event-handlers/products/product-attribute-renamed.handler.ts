import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductAttributeRenamed } from '@products/domain/events/product-attribute-renamed.event';

import { changedLines } from './product-tree-audit-lines';

@DomainEventHandler(ProductAttributeRenamed)
export class ProductAttributeRenamedAuditHandler implements DomainEventHandlerOf<ProductAttributeRenamed> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductAttributeRenamed): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductAttribute,
      event.attributeId,
      AuditAction.Edited,
      changedLines([['name', event.previousName, event.newName]]),
    );
  }
}
