import { ApplicationException } from '@framework/application';

// Thrown while editing an MI when `replacesComponentId`/`replacesMaterialId`
// names no line of its current composition (a material: of the component the
// entry keeps or replaces). A 400
// `manufacturing-instruction-composition-entry-not-found` carrying `entryId`:
// the request refers to a line that does not exist.
export class ManufacturingInstructionCompositionEntryNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly entryId: string,
  ) {
    super(message);
  }

  public static forComponent(
    id: string,
  ): ManufacturingInstructionCompositionEntryNotFound {
    return new ManufacturingInstructionCompositionEntryNotFound(
      `No component with id ${id} exists in this manufacturing instruction's composition`,
      id,
    );
  }

  public static forMaterial(
    id: string,
  ): ManufacturingInstructionCompositionEntryNotFound {
    return new ManufacturingInstructionCompositionEntryNotFound(
      `No material with id ${id} exists in this component of the manufacturing instruction`,
      id,
    );
  }
}
