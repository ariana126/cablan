import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ShiftProgramEdited } from '@shift-scheduling/domain/events/shift-program-edited.event';

import { changeLines } from './shift-audit-lines';

// An edit that left the name alone carries it as the subject, since the other
// lines don't say which program it was.
@DomainEventHandler(ShiftProgramEdited)
export class ShiftProgramEditedAuditHandler implements DomainEventHandlerOf<ShiftProgramEdited> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ShiftProgramEdited): Promise<void> {
    const renamed = event.changes.some(({ field }) => field === 'name');
    await this.projector.project(
      AuditRecordType.ShiftProgram,
      event.programId,
      AuditAction.Edited,
      event.changes.flatMap((change) => changeLines(change)),
      renamed ? null : { field: 'name', value: event.name },
    );
  }
}
