import { editHistoryItemsOf } from '@boms/application/queries/bom-edit-record.read-model';
import { BomReportRepository } from '@boms/application/service/bom-report.repository';
import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import { isResamplable } from '@boms/domain/service/resampling.policy';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { BomReportItem, BomReportPage } from './bom-report.read-model';
import { ReportBomsQuery } from './report-boms.query';

@QueryHandler(ReportBomsQuery)
export class ReportBomsHandler implements IQueryHandler<ReportBomsQuery> {
  constructor(
    private readonly bomReportRepository: BomReportRepository,
    private readonly shiftWindows: ShiftWindowsResolver,
  ) {}

  async execute(query: ReportBomsQuery): Promise<BomReportPage> {
    const result = await this.bomReportRepository.search({
      page: query.page,
      pageSize: query.pageSize,
      filters: await this.shiftWindows.resolve(query.filters),
    });

    return new BomReportPage(
      result.items.map(
        (item) =>
          new BomReportItem(
            item.id,
            item.orderNumber,
            item.trackingNumber,
            item.registeredAt.toISOString(),
            item.registeredBy,
            item.miCode,
            item.productName,
            item.approvalStatus,
            item.reviewedBy,
            item.managementNote,
            editHistoryItemsOf(item.editHistory),
            isResamplable(item.approvalStatus, item.isLatestOfTrackingNumber),
            item.productCode,
            item.sampleLength,
            item.standardBomId,
          ),
      ),
      result.total,
    );
  }
}
