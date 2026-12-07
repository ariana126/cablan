import { StandardBomReportRepository } from '@manufacturing-instructions/application/service/standard-bom-report.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { StandardBomFilterOptionsQuery } from './standard-bom-filter-options.query';
import { StandardBomFilterOptions } from './standard-bom-filter-options.read-model';

@QueryHandler(StandardBomFilterOptionsQuery)
export class StandardBomFilterOptionsHandler implements IQueryHandler<StandardBomFilterOptionsQuery> {
  constructor(
    private readonly standardBomReportRepository: StandardBomReportRepository,
  ) {}

  async execute(): Promise<StandardBomFilterOptions> {
    const options = await this.standardBomReportRepository.filterOptions();
    return new StandardBomFilterOptions(
      options.activeStatuses,
      options.productNames,
      options.componentNames,
      options.miCodes,
    );
  }
}
