import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFolderDeleted } from '@products/domain/events/product-folder-deleted.event';

// A folder deleted — one entry per folder of a deleted subtree.
@DomainEventHandler(ProductFolderDeleted)
export class ProductFolderDeletedAuditHandler implements DomainEventHandlerOf<ProductFolderDeleted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFolderDeleted): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFolder,
      event.folderId,
      AuditAction.Deleted,
      [
        { field: 'name', previousValue: event.name, newValue: '' },
        { field: 'code', previousValue: event.code, newValue: '' },
        { field: 'fullName', previousValue: event.fullName, newValue: '' },
      ],
    );
  }
}
