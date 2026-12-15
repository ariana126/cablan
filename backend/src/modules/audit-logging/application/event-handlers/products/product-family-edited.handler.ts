import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFamilyEdited } from '@products/domain/events/product-family-edited.event';

import { changedLines, listed } from './product-tree-audit-lines';

// The products it renames or moves get entries of their own
// (`ProductFullNameChanged`).
@DomainEventHandler(ProductFamilyEdited)
export class ProductFamilyEditedAuditHandler implements DomainEventHandlerOf<ProductFamilyEdited> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyEdited): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFamily,
      event.familyId,
      AuditAction.Edited,
      changedLines([
        ['name', event.previous.name, event.next.name],
        [
          'treeOrder',
          listed(event.previous.treeOrder),
          listed(event.next.treeOrder),
        ],
        [
          'nameOrder',
          listed(event.previous.nameOrder),
          listed(event.next.nameOrder),
        ],
      ]),
    );
  }
}
