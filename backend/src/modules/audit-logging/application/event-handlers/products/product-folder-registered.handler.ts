import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFolderRegistered } from '@products/domain/events/product-folder-registered.event';

// A folder of the product tree registered: its own name and code, and the full
// name and code its path gives it.
@DomainEventHandler(ProductFolderRegistered)
export class ProductFolderRegisteredAuditHandler implements DomainEventHandlerOf<ProductFolderRegistered> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFolderRegistered): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFolder,
      event.folderId,
      AuditAction.Registered,
      [
        { field: 'name', previousValue: '', newValue: event.name },
        { field: 'code', previousValue: '', newValue: event.code },
        { field: 'fullName', previousValue: '', newValue: event.fullName },
        { field: 'fullCode', previousValue: '', newValue: event.fullCode },
      ],
    );
  }
}
