import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductMoved } from '@products/domain/events/product-moved.event';

import { changedLines } from './product-tree-audit-lines';

// A product moved to another folder: its full name and code before and after,
// and its own code when its new folder gave it another (issue #148).
@DomainEventHandler(ProductMoved)
export class ProductMovedAuditHandler implements DomainEventHandlerOf<ProductMoved> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductMoved): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Moved,
      [
        {
          field: 'fullName',
          previousValue: event.previousFullName,
          newValue: event.newFullName,
        },
        {
          field: 'fullCode',
          previousValue: event.previousFullCode,
          newValue: event.newFullCode,
        },
        ...changedLines([['code', event.previousCode, event.newCode]]),
      ],
    );
  }
}
