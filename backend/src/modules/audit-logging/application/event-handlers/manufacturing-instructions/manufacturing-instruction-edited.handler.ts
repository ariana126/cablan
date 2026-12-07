import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import { compositionReplacementChanges } from '@audit-logging/application/service/audit-snapshot';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ManufacturingInstructionEdited } from '@manufacturing-instructions/domain/events/manufacturing-instruction-edited.event';

/**
 * One edit of an MI, one entry: its own change lines (a reordering's
 * `componentOrder` among them, issue #122), then the composition before and
 * after when it was replaced or corrected (issue #136) — as a product's
 * edit read before ADR 0011. The standard and daily BOMs it was carried
 * into record none.
 */
@DomainEventHandler(ManufacturingInstructionEdited)
export class ManufacturingInstructionEditedAuditHandler implements DomainEventHandlerOf<ManufacturingInstructionEdited> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ManufacturingInstructionEdited): Promise<void> {
    await this.projector.project(
      AuditRecordType.ManufacturingInstruction,
      event.manufacturingInstructionId,
      AuditAction.Edited,
      [
        ...event.changes,
        ...(event.replacedComposition === null
          ? []
          : compositionReplacementChanges(
              event.replacedComposition.previous,
              event.replacedComposition.current,
            )),
      ],
    );
  }
}
