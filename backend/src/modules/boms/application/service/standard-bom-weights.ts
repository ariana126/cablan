import { MaterialWeightDifference } from '@boms/application/queries/material-weight-difference.read-model';
import { GetStandardBomDetailQuery } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/get-standard-bom-detail.query';
import { StandardBomDetail } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';
import { Injectable } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';

/** A daily BOM's material line as recorded, before it is compared. */
export interface ActualMaterialWeight {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  /** `null` for a line never weighed (issue #136). */
  readonly actualWeight: number | null;
}

// Weights are IEEE-754 doubles, so a bare subtraction leaks float noise onto
// the wire (6.3 - 6.1 = 0.20000000000000018). Differences and sums of them are
// rounded to `WEIGHT_DECIMALS` places — far finer than any weight a person
// enters in grams, far coarser than the noise.
const WEIGHT_DECIMALS = 6;
const WEIGHT_SCALE = 10 ** WEIGHT_DECIMALS;

export function roundWeight(grams: number): number {
  return Math.round(grams * WEIGHT_SCALE) / WEIGHT_SCALE;
}

// One standard BOM's current composition, indexed by the
// `(componentId, materialId)` pair — the same pair `BomCompositionFactory`
// clones at registration. A daily BOM's line whose pair is no longer on the
// standard BOM is compared against `standardWeight: 0` rather than skipped:
// surfacing exactly that drift is the point.
export class StandardWeightTable {
  private constructor(
    private readonly weightsByPair: Map<string, number>,
    private readonly total: number,
  ) {}

  static of(standardBom: StandardBomDetail): StandardWeightTable {
    const weightsByPair = new Map<string, number>();
    let total = 0;
    for (const component of standardBom.components) {
      for (const material of component.materials) {
        weightsByPair.set(
          pairKey(component.componentId, material.materialId),
          material.weight,
        );
        total += material.weight;
      }
    }
    return new StandardWeightTable(weightsByPair, roundWeight(total));
  }

  /** The sum of every material weight on the standard BOM's current composition. */
  totalWeight(): number {
    return this.total;
  }

  /**
   * The total without the standard weights of `pairs` — the lines a daily BOM
   * holds unmeasured (issue #136), so that a line the System Admin's
   * correction added since it was registered weighs on neither side.
   */
  totalWeightWithout(
    pairs: readonly { componentId: string; materialId: string }[],
  ): number {
    const leftOut = pairs.reduce(
      (sum, { componentId, materialId }) =>
        sum + (this.weightsByPair.get(pairKey(componentId, materialId)) ?? 0),
      0,
    );
    return roundWeight(this.total - leftOut);
  }

  differenceOf(material: ActualMaterialWeight): MaterialWeightDifference {
    const standardWeight =
      this.weightsByPair.get(
        pairKey(material.componentId, material.materialId),
      ) ?? 0;
    return new MaterialWeightDifference(
      material.componentId,
      material.componentName,
      material.materialId,
      material.materialName,
      material.actualWeight,
      standardWeight,
      // An unmeasured line deviates by nothing anyone measured.
      material.actualWeight === null
        ? null
        : roundWeight(Math.abs(material.actualWeight - standardWeight)),
    );
  }
}

/**
 * A line of a daily BOM pinned to no standard BOM (ADR 0011: its MI has none
 * yet): nothing to compare it to, so its standard weight and difference are
 * `null`.
 */
export function uncomparedLine(
  material: ActualMaterialWeight,
): MaterialWeightDifference {
  return new MaterialWeightDifference(
    material.componentId,
    material.componentName,
    material.materialId,
    material.materialName,
    material.actualWeight,
    null,
    null,
  );
}

function pairKey(componentId: string, materialId: string): string {
  return `${componentId}::${materialId}`;
}

// The read-side crossing into `manufacturing-instructions` that every
// "deviation from standard" read shares: the dashboard's per-product rows,
// the post-registration preview and the export. It dispatches
// `GetStandardBomDetailQuery` on the `QueryBus` — the only thing the
// `standard-bom-weights-reuse-is-narrow` carve-out in `.dependency-cruiser.cjs`
// lets this file import from that module — for the standard BOM a daily BOM
// is pinned to (ADR 0011), never "the MI's current one". A standard BOM that
// no longer exists propagates the query's `EntityNotFound`; a pinned one
// cannot be deleted (issue #94). See src/modules/boms/CLAUDE.md.
@Injectable()
export class StandardBomWeights {
  constructor(private readonly queryBus: QueryBus) {}

  async ofStandardBom(standardBomId: string): Promise<StandardWeightTable> {
    const standardBom = await this.queryBus.execute<
      GetStandardBomDetailQuery,
      StandardBomDetail
    >(new GetStandardBomDetailQuery(standardBomId));
    return StandardWeightTable.of(standardBom);
  }
}
