import { editHistoryItemsOf } from '@boms/application/queries/bom-edit-record.read-model';
import { MaterialWeightDifference } from '@boms/application/queries/material-weight-difference.read-model';
import {
  BomDashboardRepository,
  ProductDailyBomRecord,
} from '@boms/application/service/bom-dashboard.repository';
import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import {
  roundWeight,
  StandardBomWeights,
  StandardWeightTable,
  uncomparedLine,
} from '@boms/application/service/standard-bom-weights';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetProductDailyBomsQuery } from './get-product-daily-boms.query';
import { ProductDailyBom } from './product-daily-bom.read-model';

// The per-product detail of the daily-BOM dashboard. For each daily BOM
// returned by `BomDashboardRepository`, the handler compares every material
// line with the standard BOM it is pinned to (ADR 0011) through
// `StandardBomWeights` (the module's one read-side crossing into
// manufacturing-instructions for this, shared with the post-registration
// preview — see src/modules/boms/CLAUDE.md), fetching each distinct standard
// BOM once. The BOM's score is the sum of its lines' differences, rounded the
// same way, and the result is sorted by score desc so the dashboard can render
// the highest-deviation BOMs first. A daily BOM pinned to nothing has no
// score and is listed after them, newest first — it never fails the request.
@QueryHandler(GetProductDailyBomsQuery)
export class GetProductDailyBomsHandler implements IQueryHandler<GetProductDailyBomsQuery> {
  constructor(
    private readonly bomDashboardRepository: BomDashboardRepository,
    private readonly standardBomWeights: StandardBomWeights,
    private readonly shiftWindows: ShiftWindowsResolver,
  ) {}

  async execute(query: GetProductDailyBomsQuery): Promise<ProductDailyBom[]> {
    const records = await this.bomDashboardRepository.listProductDailyBoms(
      query.productId,
      await this.shiftWindows.resolve(query.filters),
    );

    const tablesById = new Map<string, StandardWeightTable>();
    const scored: ProductDailyBom[] = [];
    const unpinned: ProductDailyBom[] = [];
    for (const record of records) {
      if (record.standardBomId === null) {
        unpinned.push(buildUnpinnedDailyBom(record));
        continue;
      }
      let standardWeights = tablesById.get(record.standardBomId);
      if (!standardWeights) {
        standardWeights = await this.standardBomWeights.ofStandardBom(
          record.standardBomId,
        );
        tablesById.set(record.standardBomId, standardWeights);
      }
      scored.push(buildProductDailyBom(record, standardWeights));
    }
    scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    // ISO 8601 in UTC sorts as text.
    unpinned.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
    return [...scored, ...unpinned];
  }
}

function buildProductDailyBom(
  record: ProductDailyBomRecord,
  standardWeights: StandardWeightTable,
): ProductDailyBom {
  const lines = record.materials.map((material) =>
    standardWeights.differenceOf(material),
  );
  // An unmeasured line (issue #136) adds nothing to the score.
  const score = lines.reduce((sum, line) => sum + (line.difference ?? 0), 0);

  return productDailyBomOf(record, roundWeight(score), lines);
}

// ADR 0011: a daily BOM whose MI has no standard BOM yet is compared to
// nothing — no score, every line's standard weight and difference `null`.
function buildUnpinnedDailyBom(record: ProductDailyBomRecord): ProductDailyBom {
  return productDailyBomOf(
    record,
    null,
    record.materials.map((material) => uncomparedLine(material)),
  );
}

function productDailyBomOf(
  record: ProductDailyBomRecord,
  score: number | null,
  lines: MaterialWeightDifference[],
): ProductDailyBom {
  return new ProductDailyBom(
    record.id,
    record.orderNumber,
    record.trackingNumber,
    record.registeredAt.toISOString(),
    record.registeredBy,
    record.description ?? undefined,
    record.miCode,
    record.sampleLength,
    record.approvalStatus,
    record.reviewedBy,
    record.managementNote,
    editHistoryItemsOf(record.editHistory),
    score,
    lines,
    record.standardBomId,
  );
}
