import { DomainException } from '@framework/domain';

/** A line of the MI a standard BOM's weights left out. */
export interface MissingStandardBomWeight {
  readonly componentName: string;
  readonly materialName: string;
}

// Thrown when a standard BOM's weights leave out a `(component, material)`
// line of its MI (ADR 0011): every line of the MI is weighed. `missing` lists
// every such line, in the MI's order. A 400 `standard-bom-weight-missing`.
export class StandardBomWeightMissing extends DomainException {
  private constructor(
    message: string,
    public readonly missing: readonly MissingStandardBomWeight[],
  ) {
    super(message);
  }

  public static of(
    missing: readonly MissingStandardBomWeight[],
  ): StandardBomWeightMissing {
    return new StandardBomWeightMissing(
      `A standard BOM weighs every line of its MI; missing: ${missing
        .map(
          ({ componentName, materialName }) =>
            `${componentName}/${materialName}`,
        )
        .join(', ')}`,
      missing,
    );
  }
}
