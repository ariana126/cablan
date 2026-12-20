import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { recordTypesHiddenFrom } from '@audit-logging/application/service/audit-visibility';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { AuditLogFilterOptionsQuery } from './audit-log-filter-options.query';
import { AuditLogFilterOptions } from './audit-log-filter-options.read-model';

@QueryHandler(AuditLogFilterOptionsQuery)
export class AuditLogFilterOptionsHandler implements IQueryHandler<AuditLogFilterOptionsQuery> {
  constructor(private readonly auditLogRepository: AuditLogRepository) {}

  async execute(
    query: AuditLogFilterOptionsQuery = new AuditLogFilterOptionsQuery(),
  ): Promise<AuditLogFilterOptions> {
    const options = await this.auditLogRepository.filterOptions(
      recordTypesHiddenFrom(query.viewerRole),
    );
    return new AuditLogFilterOptions(
      options.actors,
      options.recordTypes,
      options.actions,
    );
  }
}
