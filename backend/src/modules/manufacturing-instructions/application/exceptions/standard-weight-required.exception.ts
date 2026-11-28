import { ApplicationException } from '@framework/application';

/** A standard BOM lacking a standard weight for a material line the product's correction adds. */
export interface MissingStandardWeight {
  readonly miCode: string;
  readonly componentName: string;
  readonly materialName: string;
}

// Thrown while the System Admin's correction of a product in use (issue #136)
// is carried into its standard BOMs, when a line it adds lacks a positive
// standard weight for one of them (`missing`), or carries one for a standard
// BOM not of that product (`unknownStandardBomIds`). It rolls the whole edit
// back. A 400 `standard-weight-required`: the request's own content is
// incomplete. Checked here, not by `products`, which may not read the
// standard BOMs.
export class StandardWeightRequired extends ApplicationException {
  private constructor(
    message: string,
    public readonly missing: readonly MissingStandardWeight[],
    public readonly unknownStandardBomIds: readonly string[],
  ) {
    super(message);
  }

  public static of(
    missing: readonly MissingStandardWeight[],
    unknownStandardBomIds: readonly string[],
  ): StandardWeightRequired {
    const parts = [
      ...missing.map(
        ({ miCode, componentName, materialName }) =>
          `standard BOM ${miCode} has no standard weight for material ${materialName} of component ${componentName}`,
      ),
      ...unknownStandardBomIds.map(
        (id) => `standard BOM ${id} is not one of the product's`,
      ),
    ];
    return new StandardWeightRequired(
      `Standard weights are required: ${parts.join('; ')}`,
      missing,
      unknownStandardBomIds,
    );
  }
}
