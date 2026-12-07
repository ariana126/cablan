import { DomainException } from '@framework/domain';

// Thrown when a standard BOM's weights name a `(component, material)` pair
// its MI does not hold (ADR 0011). A 400 `standard-bom-line-not-in-mi`.
export class StandardBomLineNotInMi extends DomainException {
  private constructor(
    message: string,
    public readonly componentId: string,
    public readonly materialId: string,
  ) {
    super(message);
  }

  public static of(
    componentId: string,
    materialId: string,
  ): StandardBomLineNotInMi {
    return new StandardBomLineNotInMi(
      `Material ${materialId} of component ${componentId} is not a line of the standard BOM's MI`,
      componentId,
      materialId,
    );
  }
}
