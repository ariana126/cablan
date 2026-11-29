import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { AuditSnapshot } from '@audit-logging/application/service/audit-snapshot';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductDeleted } from '@products/domain/events/product-deleted.event';

@DomainEventHandler(ProductDeleted)
export class ProductDeletedAuditHandler implements DomainEventHandlerOf<ProductDeleted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductDeleted): Promise<void> {
    await this.projector.project(
      AuditRecordType.Product,
      event.productId,
      AuditAction.Deleted,
      // Its place in the product tree too; a code a product not yet carried
      // over lacks is left out.
      AuditSnapshot.of(
        {
          name: event.name,
          code: event.code,
          fullName: event.fullName,
          fullCode: event.fullCode,
        },
        event.components,
      ).asDeletion(),
    );
  }
}
