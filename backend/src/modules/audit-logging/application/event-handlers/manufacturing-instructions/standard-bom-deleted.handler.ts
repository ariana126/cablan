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
import { StandardBomDeleted } from '@manufacturing-instructions/domain/events/standard-bom-deleted.event';

@DomainEventHandler(StandardBomDeleted)
export class StandardBomDeletedAuditHandler implements DomainEventHandlerOf<StandardBomDeleted> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: StandardBomDeleted): Promise<void> {
    await this.projector.project(
      AuditRecordType.StandardBom,
      event.standardBomId,
      AuditAction.Deleted,
      AuditSnapshot.of(
        {
          miCode: event.snapshot.miCode,
          productName: event.snapshot.productName,
          standardLength: event.snapshot.standardLength,
          active: event.snapshot.active,
          description: event.snapshot.description,
        },
        event.snapshot.components,
      ).asDeletion(),
    );
  }
}
