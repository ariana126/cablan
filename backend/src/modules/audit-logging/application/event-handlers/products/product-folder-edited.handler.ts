import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFolderEdited } from '@products/domain/events/product-folder-edited.event';

import { changedLines } from './product-tree-audit-lines';

// A folder renamed and/or re-coded: a line for each that changed. The products
// below it get entries of their own (`ProductFullNameChanged`).
@DomainEventHandler(ProductFolderEdited)
export class ProductFolderEditedAuditHandler implements DomainEventHandlerOf<ProductFolderEdited> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFolderEdited): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFolder,
      event.folderId,
      AuditAction.Edited,
      changedLines([
        ['name', event.previousName, event.newName],
        ['code', event.previousCode, event.newCode],
      ]),
    );
  }
}
