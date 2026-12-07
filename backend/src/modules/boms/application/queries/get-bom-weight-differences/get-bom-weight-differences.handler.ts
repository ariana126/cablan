import { BomReportRepository } from '@boms/application/service/bom-report.repository';
import {
  ActualMaterialWeight,
  StandardBomWeights,
  uncomparedLine,
} from '@boms/application/service/standard-bom-weights';
import { EntityNotFound } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { BomWeightDifferences } from './bom-weight-differences.read-model';
import { GetBomWeightDifferencesQuery } from './get-bom-weight-differences.query';

// The post-registration preview: one daily BOM's material lines measured
// against the standard BOM it is pinned to (ADR 0011), through the same
// `StandardBomWeights` comparison the dashboard's per-product rows use, so the
// two show identical numbers. Reads the BOM through `BomReportRepository`'s
// detail projection (the one `GET /boms/:id` uses) — read-only, no aggregate.
@QueryHandler(GetBomWeightDifferencesQuery)
export class GetBomWeightDifferencesHandler implements IQueryHandler<GetBomWeightDifferencesQuery> {
  constructor(
    private readonly bomReportRepository: BomReportRepository,
    private readonly standardBomWeights: StandardBomWeights,
  ) {}

  async execute(
    query: GetBomWeightDifferencesQuery,
  ): Promise<BomWeightDifferences> {
    const record = await this.bomReportRepository.findDetailById(query.bomId);
    if (!record) {
      throw EntityNotFound.withId(query.bomId);
    }

    const lines: ActualMaterialWeight[] = record.components.flatMap(
      (component) =>
        component.materials.map((material) => ({
          componentId: component.id,
          componentName: component.name,
          materialId: material.id,
          materialName: material.name,
          actualWeight: material.weight,
        })),
    );
    // ADR 0011: pinned to no standard BOM, it is compared to nothing.
    if (record.standardBomId === null) {
      return new BomWeightDifferences(
        lines.map((line) => uncomparedLine(line)),
        null,
      );
    }
    const standardWeights = await this.standardBomWeights.ofStandardBom(
      record.standardBomId,
    );
    return new BomWeightDifferences(
      lines.map((line) => standardWeights.differenceOf(line)),
      record.standardBomId,
    );
  }
}
