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
import { ProductFamilyDeleted } from '@products/domain/events/product-family-deleted.event';

import { listed } from './product-tree-audit-lines';

@DomainEventHandler(ProductFamilyDeleted)
export class ProductFamilyDeletedAuditHandler implements DomainEventHandlerOf<ProductFamilyDeleted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyDeleted): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFamily,
      event.familyId,
      AuditAction.Deleted,
      AuditSnapshot.of({
        name: event.name,
        treeOrder: listed(event.treeOrder),
      }).asDeletion(),
    );
  }
}
