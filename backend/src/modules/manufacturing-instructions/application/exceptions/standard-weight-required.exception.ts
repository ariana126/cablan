import { ApplicationException } from '@framework/application';

/** A standard BOM of the MI lacking a standard weight for a line the correction adds. */
export interface MissingStandardWeight {
  readonly standardBomId: string;
  /** When the standard BOM was registered, ISO 8601 — how a person tells them apart. */
  readonly registeredAt: string;
  readonly componentName: string;
  readonly materialName: string;
}

// Thrown when the System Admin's correction of an MI in use (issue #136)
// adds a line without a positive standard weight for every standard BOM of
// the MI (`missing`), or gives one for a standard BOM not of the MI
// (`unknownStandardBomIds`). Nothing is written. A 400
// `standard-weight-required`.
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
        ({ standardBomId, componentName, materialName }) =>
          `standard BOM ${standardBomId} has no standard weight for material ${materialName} of component ${componentName}`,
      ),
      ...unknownStandardBomIds.map(
        (id) =>
          `standard BOM ${id} is not one of the manufacturing instruction's`,
      ),
    ];
    return new StandardWeightRequired(
      `Standard weights are required: ${parts.join('; ')}`,
      missing,
      unknownStandardBomIds,
    );
  }
}
