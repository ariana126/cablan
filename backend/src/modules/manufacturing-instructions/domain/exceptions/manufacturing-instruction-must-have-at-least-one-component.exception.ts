import { DomainException } from '@framework/domain';

// A 400 `manufacturing-instruction-must-have-at-least-one-component`: the
// composition is empty — checked up front by the application
// (`assertCompositionInvariants`), and by the MI itself on the System
// Admin's correction, whose removals may leave it so (issue #147).
export class ManufacturingInstructionMustHaveAtLeastOneComponent extends DomainException {
  private constructor(message: string) {
    super(message);
  }

  public static create(): ManufacturingInstructionMustHaveAtLeastOneComponent {
    return new ManufacturingInstructionMustHaveAtLeastOneComponent(
      'A manufacturing instruction must have at least one component',
    );
  }
}
