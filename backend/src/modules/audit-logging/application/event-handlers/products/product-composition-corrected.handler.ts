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
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Edited,
      [
        ...nameChange,
        ...compositionReplacementChanges(event.previous, event.current),
      ],
    );
  }
}
