import { ExportStandardBomsHandler } from '@manufacturing-instructions/application/queries/export-standard-boms/export-standard-boms.handler';
import { GetManufacturingInstructionHandler } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.handler';
import { GetManufacturingInstructionByMiCodeHandler } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.handler';
import { GetManufacturingInstructionDependentsHandler } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-dependents/get-manufacturing-instruction-dependents.handler';
import { GetStandardBomDetailHandler } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/get-standard-bom-detail.handler';
import { GetStandardBomReportDetailHandler } from '@manufacturing-instructions/application/queries/get-standard-bom-report-detail/get-standard-bom-report-detail.handler';
import { ListManufacturingInstructionsHandler } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/list-manufacturing-instructions.handler';
import { ListStandardBomsHandler } from '@manufacturing-instructions/application/queries/list-standard-boms/list-standard-boms.handler';
import { ReportStandardBomsHandler } from '@manufacturing-instructions/application/queries/report-standard-boms/report-standard-boms.handler';
import { StandardBomFilterOptionsHandler } from '@manufacturing-instructions/application/queries/standard-bom-filter-options/standard-bom-filter-options.handler';

export const QueryHandlers = [
  // manufacturing instructions
  ListManufacturingInstructionsHandler,
  GetManufacturingInstructionHandler,
  GetManufacturingInstructionByMiCodeHandler,
  GetManufacturingInstructionDependentsHandler,
  // standard BOMs
  ListStandardBomsHandler,
  GetStandardBomDetailHandler,
  GetStandardBomReportDetailHandler,
  ReportStandardBomsHandler,
  StandardBomFilterOptionsHandler,
  ExportStandardBomsHandler,
];
