import { ApplicationException } from '@framework/application';

// A 400 `manufacturing-instruction-component-must-have-at-least-one-material`
// carrying the component's id.
export class ManufacturingInstructionComponentMustHaveAtLeastOneMaterial extends ApplicationException {
  private constructor(
    message: string,
    public readonly componentId: string,
  ) {
    super(message);
  }

  public static forComponent(
    componentId: string,
  ): ManufacturingInstructionComponentMustHaveAtLeastOneMaterial {
    return new ManufacturingInstructionComponentMustHaveAtLeastOneMaterial(
      `Component ${componentId} must have at least one material`,
      componentId,
    );
  }
}
