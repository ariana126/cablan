import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { recordTypesHiddenFrom } from '@audit-logging/application/service/audit-visibility';
import { EntityNotFound } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  AuditLogChangeItem,
  AuditLogChanges,
  AuditLogSubject,
} from './audit-log-changes.read-model';
import { GetAuditLogChangesQuery } from './get-audit-log-changes.query';

@QueryHandler(GetAuditLogChangesQuery)
export class GetAuditLogChangesHandler implements IQueryHandler<GetAuditLogChangesQuery> {
  constructor(private readonly auditLogRepository: AuditLogRepository) {}

  async execute(query: GetAuditLogChangesQuery): Promise<AuditLogChanges> {
    const record = await this.auditLogRepository.findChangesByEntryId(
      query.auditLogEntryId,
    );
    if (
      record === null ||
      recordTypesHiddenFrom(query.viewerRole).includes(record.recordType)
    ) {
      throw EntityNotFound.withId(query.auditLogEntryId);
    }

    return new AuditLogChanges(
      record.changes.map(
        (change) =>
          new AuditLogChangeItem(
            change.field,
            change.previousValue,
            change.newValue,
          ),
      ),
      record.subject === null
        ? null
        : new AuditLogSubject(record.subject.field, record.subject.value),
    );
  }
}
