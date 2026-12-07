import { ApplicationException } from '@framework/application';

// Thrown when a standard BOM is registered for an MI that does not exist. A
// 400 `standard-bom-manufacturing-instruction-not-found` carrying
// `manufacturingInstructionId`: the request body's own id is wrong.
export class StandardBomManufacturingInstructionNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly manufacturingInstructionId: string,
  ) {
    super(message);
  }

  public static withId(
    manufacturingInstructionId: string,
  ): StandardBomManufacturingInstructionNotFound {
    return new StandardBomManufacturingInstructionNotFound(
      `No manufacturing instruction with id ${manufacturingInstructionId} exists`,
      manufacturingInstructionId,
    );
  }
}
