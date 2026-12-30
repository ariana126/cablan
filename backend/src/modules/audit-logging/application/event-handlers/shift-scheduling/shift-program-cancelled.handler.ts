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
import { ShiftProgramCancelled } from '@shift-scheduling/domain/events/shift-program-cancelled.event';

import { programTexts } from './shift-audit-lines';

@DomainEventHandler(ShiftProgramCancelled)
export class ShiftProgramCancelledAuditHandler implements DomainEventHandlerOf<ShiftProgramCancelled> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ShiftProgramCancelled): Promise<void> {
    await this.projector.project(
      AuditRecordType.ShiftProgram,
      event.programId,
      AuditAction.Cancelled,
      AuditSnapshot.of(programTexts(event.snapshot)).asDeletion(),
    );
  }
}
