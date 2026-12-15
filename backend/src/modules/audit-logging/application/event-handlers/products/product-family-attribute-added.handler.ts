import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFamilyAttributeAdded } from '@products/domain/events/product-family-attribute-added.event';

import { changedLines, listed } from './product-tree-audit-lines';

@DomainEventHandler(ProductFamilyAttributeAdded)
export class ProductFamilyAttributeAddedAuditHandler implements DomainEventHandlerOf<ProductFamilyAttributeAdded> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyAttributeAdded): Promise<void> {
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
