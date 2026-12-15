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
import { ProductFamilyRegistered } from '@products/domain/events/product-family-registered.event';

import { listed } from './product-tree-audit-lines';

@DomainEventHandler(ProductFamilyRegistered)
export class ProductFamilyRegisteredAuditHandler implements DomainEventHandlerOf<ProductFamilyRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFamily,
      event.familyId,
      AuditAction.Registered,
      AuditSnapshot.of({
        name: event.name,
        treeOrder: listed(event.treeOrder),
        nameOrder: listed(event.nameOrder),
      }).asRegistration(),
    );
  }
}
