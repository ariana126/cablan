import { ApplicationException } from '@framework/application';

// A 400 `manufacturing-instruction-must-have-at-least-one-component`.
export class ManufacturingInstructionMustHaveAtLeastOneComponent extends ApplicationException {
  private constructor(message: string) {
    super(message);
  }

  public static create(): ManufacturingInstructionMustHaveAtLeastOneComponent {
    return new ManufacturingInstructionMustHaveAtLeastOneComponent(
      'A manufacturing instruction must have at least one component',
    );
  }
}
