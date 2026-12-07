import { ApplicationException } from '@framework/application';

// Thrown when an MI's composition names a component or material that is not
// registered in the catalog. A 400 `manufacturing-instruction-component-not-found`
// (`ManufacturingInstructionComponentNotFound`) or
// `manufacturing-instruction-material-not-found`
// (`ManufacturingInstructionMaterialNotFound`), each carrying the id.
export class ManufacturingInstructionComponentNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly componentId: string,
  ) {
    super(message);
  }

  public static withId(
    componentId: string,
  ): ManufacturingInstructionComponentNotFound {
    return new ManufacturingInstructionComponentNotFound(
      `No component with id ${componentId} is registered`,
      componentId,
    );
  }
}

export class ManufacturingInstructionMaterialNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly materialId: string,
  ) {
    super(message);
  }

  public static withId(
    materialId: string,
  ): ManufacturingInstructionMaterialNotFound {
    return new ManufacturingInstructionMaterialNotFound(
      `No material with id ${materialId} is registered`,
      materialId,
    );
  }
}
