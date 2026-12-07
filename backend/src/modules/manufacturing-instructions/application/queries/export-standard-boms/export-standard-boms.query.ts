import { StandardBomReportFilters } from '@manufacturing-instructions/application/service/standard-bom-report.repository';

export class ExportStandardBomsQuery {
  constructor(public readonly filters: StandardBomReportFilters) {}
}
