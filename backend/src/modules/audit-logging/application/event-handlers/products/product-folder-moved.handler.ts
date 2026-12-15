import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFolderMoved } from '@products/domain/events/product-folder-moved.event';

import { changedLines } from './product-tree-audit-lines';

// A folder moved: its parent, by full name, before and after — the root read as
// «-» — and its code, when its new parent gave it another (issue #148).
const ROOT = '-';

@DomainEventHandler(ProductFolderMoved)
export class ProductFolderMovedAuditHandler implements DomainEventHandlerOf<ProductFolderMoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFolderMoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFolder,
      event.folderId,
      AuditAction.Moved,
      [
        {
          field: 'parent',
          previousValue: event.previousParentFullName || ROOT,
          newValue: event.newParentFullName || ROOT,
        },
        ...changedLines([['code', event.previousCode, event.newCode]]),
      ],
    );
  }
}
