import { ApplicationException } from '@framework/application';

// Thrown when the `miCode` a BOM registration or edit names does not resolve
// to an existing MI (ADR 0011) — translated from
// `GetManufacturingInstructionByMiCodeQuery`'s `EntityNotFound` (a generic 404
// from manufacturing-instructions' own point of view) into a 400 here, since a
// bad MI code in *this* request's own body is a defect in the request's
// content, not a conflict with existing state. Its problem type and its
// `standardBomMiCode` extension member are kept from before the MI: they are
// on the wire. See `BomCompositionFactory` and src/modules/boms/CLAUDE.md.
export class BomManufacturingInstructionNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly standardBomMiCode: string,
  ) {
    super(message);
  }

  public static withMiCode(
    standardBomMiCode: string,
  ): BomManufacturingInstructionNotFound {
    return new BomManufacturingInstructionNotFound(
      `No manufacturing instruction exists with MI code ${standardBomMiCode}`,
      standardBomMiCode,
    );
  }
}
