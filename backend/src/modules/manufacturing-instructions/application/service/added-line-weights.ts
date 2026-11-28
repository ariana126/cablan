import {
  AddedCompositionLine,
  CompositionChange,
} from '@framework/application';
import {
  MissingStandardWeight,
  StandardWeightRequired,
} from '@manufacturing-instructions/application/exceptions';

/** A standard BOM of the corrected product, as the weights are checked against it. */
export interface StandardBomOfProduct {
  readonly id: string;
  readonly miCode: string;
}

/**
 * The standard weight of every line the System Admin's correction of a
 * product adds (issue #136), for every standard BOM of that product — checked
 * whole before any is used: each added line needs a positive weight for each
 * of the product's standard BOMs, and none may name a standard BOM that is
 * not the product's. Otherwise `StandardWeightRequired`, listing what is
 * missing standard BOM by standard BOM (in the order given), line by line.
 * Pure: the propagator reads the standard BOMs and writes the lines.
 */
export class AddedLineWeights {
  private constructor(private readonly weights: ReadonlyMap<string, number>) {}

  static of(
    change: CompositionChange,
    standardBoms: readonly StandardBomOfProduct[],
  ): AddedLineWeights {
    const knownIds = new Set(standardBoms.map((standardBom) => standardBom.id));
    const unknownStandardBomIds = [
      ...new Set(
        change.added.flatMap((line) =>
          line.standardWeights
            .map((given) => given.standardBomId)
            .filter((id) => !knownIds.has(id)),
        ),
      ),
    ];
    const weights = new Map<string, number>();
    const missing: MissingStandardWeight[] = [];
    for (const standardBom of standardBoms) {
      for (const line of change.added) {
        const weight = line.standardWeights.find(
          (given) => given.standardBomId === standardBom.id,
        )?.weight;
        if (weight === undefined || Number.isNaN(weight) || weight <= 0) {
          missing.push({
            miCode: standardBom.miCode,
            componentName: line.componentName,
            materialName: line.materialName,
          });
        } else {
          weights.set(AddedLineWeights.keyOf(standardBom.id, line), weight);
        }
      }
    }
    if (missing.length > 0 || unknownStandardBomIds.length > 0) {
      throw StandardWeightRequired.of(missing, unknownStandardBomIds);
    }
    return new AddedLineWeights(weights);
  }

  /** The standard weight `standardBomId` takes for the added `line`. */
  weightFor(standardBomId: string, line: AddedCompositionLine): number {
    const weight = this.weights.get(
      AddedLineWeights.keyOf(standardBomId, line),
    );
    if (weight === undefined) {
      throw new Error(
        `No standard weight was checked for standard BOM ${standardBomId}`,
      );
    }
    return weight;
  }

  private static keyOf(
    standardBomId: string,
    line: AddedCompositionLine,
  ): string {
    return `${standardBomId}::${line.componentId}::${line.materialId}`;
  }
}
