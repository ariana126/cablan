import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFamilyAttributeRemoved } from '@products/domain/events/product-family-attribute-removed.event';

import { changedLines, listed } from './product-tree-audit-lines';

@DomainEventHandler(ProductFamilyAttributeRemoved)
export class ProductFamilyAttributeRemovedAuditHandler implements DomainEventHandlerOf<ProductFamilyAttributeRemoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyAttributeRemoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFamily,
      event.familyId,
      AuditAction.Edited,
      changedLines([
        [
          'treeOrder',
          listed(event.previousTreeOrder),
          listed(event.newTreeOrder),
        ],
      ]),
    );
  }
}
