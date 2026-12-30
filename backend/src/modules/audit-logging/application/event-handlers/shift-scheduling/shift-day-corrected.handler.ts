import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLogProjector } from '@audit-logging/application/service/audit-log-projector.service';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { ShiftDayCorrected } from '@shift-scheduling/domain/events/shift-day-corrected.event';

import { shiftsText } from './shift-audit-lines';

// Under the programs' record type, though its record is the correction: a reader
// looks for the day among what happened to the shift programs.
@DomainEventHandler(ShiftDayCorrected)
export class ShiftDayCorrectedAuditHandler implements DomainEventHandlerOf<ShiftDayCorrected> {
  constructor(private readonly projector: AuditLogProjector) {}

  async handle(event: ShiftDayCorrected): Promise<void> {
    await this.projector.project(
      AuditRecordType.ShiftProgram,
      event.correctionId,
      AuditAction.DayCorrected,
      [
        {
          field: 'shifts',
          previousValue: shiftsText(event.before),
          newValue: shiftsText(event.after),
        },
      ],
      { field: 'day', value: event.date },
    );
  }
}
