import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';

import {
  changedLines,
  PRODUCT_NAMING_LABELS,
} from './product-tree-audit-lines';

@DomainEventHandler(ProductRenamed)
export class ProductRenamedAuditHandler implements DomainEventHandlerOf<ProductRenamed> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductRenamed): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Edited,
      // A name, code or naming change (the product tree added the code,
      // issue #141 the naming): a line for each that changed, the naming in
      // the words the reader knows it by.
      changedLines([
        ['name', event.previousName, event.newName],
        ['code', event.previousCode, event.newCode],
        [
          'naming',
          PRODUCT_NAMING_LABELS[event.previousNaming],
          PRODUCT_NAMING_LABELS[event.naming],
        ],
      ]),
    );
  }
}
