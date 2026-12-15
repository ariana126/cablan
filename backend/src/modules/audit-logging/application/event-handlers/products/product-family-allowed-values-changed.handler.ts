import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ProductFamilyAllowedValuesChanged } from '@products/domain/events/product-family-allowed-values-changed.event';

import { allowedValuesLine, changedLines } from './product-tree-audit-lines';

@DomainEventHandler(ProductFamilyAllowedValuesChanged)
export class ProductFamilyAllowedValuesChangedAuditHandler implements DomainEventHandlerOf<ProductFamilyAllowedValuesChanged> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ProductFamilyAllowedValuesChanged): Promise<void> {
    await this.projector.project(
      AuditRecordType.ProductFamily,
      event.familyId,
      AuditAction.Edited,
      changedLines([
        allowedValuesLine(
          event.attributeName,
          event.branch,
          event.previousValues,
          event.newValues,
        ),
        ...event.droppedLists.map(({ attributeName, branch, values }) =>
          allowedValuesLine(attributeName, branch, values, null),
        ),
      ]),
    );
  }
}
