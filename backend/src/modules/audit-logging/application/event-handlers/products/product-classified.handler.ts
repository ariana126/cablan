import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductClassified } from '@products/domain/events/product-classified.event';

import {
  changedLines,
  PRODUCT_NAMING_LABELS,
} from './product-tree-audit-lines';

@DomainEventHandler(ProductClassified)
export class ProductClassifiedAuditHandler implements DomainEventHandlerOf<ProductClassified> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductClassified): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Classified,
      changedLines([
        ['name', event.previousName, event.fullName],
        ['code', event.previousCode, event.code],
        [
          'naming',
          PRODUCT_NAMING_LABELS[event.previousNaming],
          PRODUCT_NAMING_LABELS[event.naming],
        ],
        ['fullName', event.previousName, event.fullName],
        ['fullCode', event.previousFullCode, event.fullCode],
      ]),
    );
  }
}
