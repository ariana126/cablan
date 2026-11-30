import {
  AuditAction,
  AuditChange,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { compositionReplacementChanges } from '@audit-logging/application/service/audit-snapshot';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductCompositionCorrected } from '@products/domain/events/product-composition-corrected.event';

import { PRODUCT_NAMING_LABELS } from './product-tree-audit-lines';

/**
 * The System Admin's correction of a product's composition in use (issue
 * #136): the product's one `Edited` entry — a `name` line first when the
 * same edit corrected the name, then the `component` lines of what the
 * composition changed. The standard and daily BOMs it was carried into
 * record none.
 */
@DomainEventHandler(ProductCompositionCorrected)
export class ProductCompositionCorrectedAuditHandler implements DomainEventHandlerOf<ProductCompositionCorrected> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductCompositionCorrected): Promise<void> {
    const nameChange: AuditChange[] =
      event.previousName === event.newName
        ? []
        : [
            {
              field: 'name',
              previousValue: event.previousName,
              newValue: event.newName,
            },
          ];
    // Issue #141: a naming changed in the same edit, after the name.
    const namingChange: AuditChange[] =
      event.previousNaming === event.naming
        ? []
        : [
            {
              field: 'naming',
              previousValue: PRODUCT_NAMING_LABELS[event.previousNaming],
              newValue: PRODUCT_NAMING_LABELS[event.naming],
            },
          ];
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Edited,
      [
        ...nameChange,
        ...namingChange,
        ...compositionReplacementChanges(event.previous, event.current),
      ],
    );
  }
}
