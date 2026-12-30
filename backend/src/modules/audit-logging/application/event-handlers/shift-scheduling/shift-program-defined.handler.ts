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
import { ShiftProgramDefined } from '@shift-scheduling/domain/events/shift-program-defined.event';

import { programTexts } from './shift-audit-lines';

@DomainEventHandler(ShiftProgramDefined)
export class ShiftProgramDefinedAuditHandler implements DomainEventHandlerOf<ShiftProgramDefined> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ShiftProgramDefined): Promise<void> {
    await this.projector.project(
      AuditRecordType.ShiftProgram,
      event.programId,
      AuditAction.Registered,
      AuditSnapshot.of(programTexts(event.snapshot)).asRegistration(),
    );
  }
}
