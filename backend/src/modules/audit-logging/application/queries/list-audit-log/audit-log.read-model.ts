import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { ShiftRef } from '@framework/application';

export class AuditLogEntryItem {
  constructor(
    public readonly id: string,
    public readonly occurredAt: string,
    public readonly actorName: string,
    public readonly recordType: AuditRecordType,
    public readonly recordId: string,
    public readonly action: AuditAction,
    /** The factory shift it happened in; `null` where no program covers it. */
    public readonly shift: ShiftRef | null,
  ) {}
}

export class AuditLogPage {
  constructor(
    public readonly items: AuditLogEntryItem[],
    public readonly total: number,
  ) {}
}
