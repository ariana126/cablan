import { StandardBomReportRepository } from '@manufacturing-instructions/application/service/standard-bom-report.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ReportStandardBomsQuery } from './report-standard-boms.query';
import {
  StandardBomReportItem,
  StandardBomReportPage,
} from './standard-bom-report.read-model';

@QueryHandler(ReportStandardBomsQuery)
export class ReportStandardBomsHandler implements IQueryHandler<ReportStandardBomsQuery> {
  constructor(
    private readonly standardBomReportRepository: StandardBomReportRepository,
  ) {}

  async execute(
    query: ReportStandardBomsQuery,
  ): Promise<StandardBomReportPage> {
    const result = await this.standardBomReportRepository.search({
      page: query.page,
      pageSize: query.pageSize,
      filters: {
        activeStatuses: query.activeStatuses,
        productNames: query.productNames,
        componentNames: query.componentNames,
        miCodes: query.miCodes,
      },
      sortBy: query.sortBy,
      sortDir: query.sortDir,
    });

    return new StandardBomReportPage(
      result.items.map(
        (item) =>
          new StandardBomReportItem(
            item.id,
            item.miCode,
            item.productName,
            item.active,
            item.manufacturingInstructionId,
            item.registeredAt.toISOString(),
            item.isCurrent,
          ),
      ),
      result.total,
    );
  }
}
