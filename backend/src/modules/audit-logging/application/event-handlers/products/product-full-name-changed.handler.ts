import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';

import { changedLines } from './product-tree-audit-lines';

// A product's full name and/or code changed by its classification or by the
// code of a folder above it: an `Edited`
// entry of the product, since its identity as people read it changed though
// nobody edited it.
@DomainEventHandler(ProductFullNameChanged)
export class ProductFullNameChangedAuditHandler implements DomainEventHandlerOf<ProductFullNameChanged> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFullNameChanged): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Edited,
      changedLines([
        ['fullName', event.previousFullName, event.newFullName],
        ['fullCode', event.previousFullCode, event.newFullCode],
      ]),
    );
  }
}
