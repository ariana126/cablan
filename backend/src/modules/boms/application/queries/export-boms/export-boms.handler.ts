import {
  BomExportRecord,
  BomReportRepository,
} from '@boms/application/service/bom-report.repository';
import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import {
  roundWeight,
  StandardBomWeights,
  StandardWeightTable,
} from '@boms/application/service/standard-bom-weights';
import { EntityNotFound } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  BomExportComponent,
  BomExportItem,
  BomExportMaterial,
  BomExportResult,
} from './bom-export.read-model';
import { ExportBomsQuery } from './export-boms.query';

// The daily-BOM export set. Besides the filtered records it weighs each daily
// BOM — one metre, its standard length, and the signed difference from the
// total of the standard BOM it is pinned to (ADR 0011) at that length —
// reading each distinct standard BOM once through `StandardBomWeights`. A
// daily BOM pinned to none, or to one that can no longer be found, leaves
// only its own difference empty (the grid writes «-») rather than failing the
// whole export. See src/modules/boms/CLAUDE.md.
@QueryHandler(ExportBomsQuery)
export class ExportBomsHandler implements IQueryHandler<ExportBomsQuery> {
  constructor(
    private readonly bomReportRepository: BomReportRepository,
    private readonly standardBomWeights: StandardBomWeights,
    private readonly shiftWindows: ShiftWindowsResolver,
  ) {}

  async execute(query: ExportBomsQuery): Promise<BomExportResult> {
    const records = await this.bomReportRepository.exportRecords(
      await this.shiftWindows.resolve(query.filters),
    );

    const tablesById = new Map<string, StandardWeightTable | null>();
    const items: BomExportItem[] = [];
    for (const record of records) {
      // ADR 0011: pinned to no standard BOM, it has nothing to differ from.
      let table: StandardWeightTable | null | undefined = null;
      if (record.standardBomId !== null) {
        table = tablesById.get(record.standardBomId);
        if (table === undefined) {
          table = await this.standardTableOf(record.standardBomId);
          tablesById.set(record.standardBomId, table);
        }
      }
      items.push(
        toExportItem(
          record,
          table?.totalWeightWithout(unmeasuredPairsOf(record)) ?? null,
        ),
      );
    }
    return new BomExportResult(items);
  }

  private async standardTableOf(
    standardBomId: string,
  ): Promise<StandardWeightTable | null> {
    try {
      return await this.standardBomWeights.ofStandardBom(standardBomId);
    } catch (error) {
      if (error instanceof EntityNotFound) {
        return null;
      }
      throw error;
    }
  }
}

/**
 * The pairs a daily BOM holds unmeasured (issue #136) — left out of its
 * standard's total too, so a line added since it was registered shows no
 * deviation. A line it never had still counts as lighter.
 */
function unmeasuredPairsOf(
  record: BomExportRecord,
): { componentId: string; materialId: string }[] {
  return record.components.flatMap((component) =>
    component.materials
      .filter((material) => material.weight === null)
      .map((material) => ({
        componentId: component.componentId,
        materialId: material.materialId,
      })),
  );
}

function toExportItem(
  record: BomExportRecord,
  standardTotal: number | null,
): BomExportItem {
  const weightPerMeter = roundWeight(
    record.components
      .flatMap((component) => component.materials)
      // An unmeasured line (issue #136) weighs nothing in the sum.
      .reduce((sum, material) => sum + (material.weight ?? 0), 0),
  );
  const standardLengthWeight = weightPerMeter * record.standardLength;
  const differenceFromStandard =
    standardTotal === null
      ? null
      : roundWeight(
          standardLengthWeight - standardTotal * record.standardLength,
        );

  return new BomExportItem(
    record.orderNumber,
    record.trackingNumber,
    record.registeredAt.toISOString(),
    record.registeredBy,
    record.miCode,
    record.standardLength,
    record.productName,
    record.description,
    record.approvalStatus,
    record.reviewedBy,
    record.managementNote,
    weightPerMeter,
    roundWeight(standardLengthWeight),
    differenceFromStandard,
    record.components.map(
      (component) =>
        new BomExportComponent(
          component.name,
          component.materials.map(
            (material) => new BomExportMaterial(material.name, material.weight),
          ),
        ),
    ),
    record.productCode,
  );
}
