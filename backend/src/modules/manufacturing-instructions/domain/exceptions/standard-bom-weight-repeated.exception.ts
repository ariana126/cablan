import { DomainException } from '@framework/domain';

// Thrown when a standard BOM's weights weigh one `(component, material)` line
// of its MI twice — the request would not say which weight it means. A 400
// `standard-bom-weight-repeated`.
export class StandardBomWeightRepeated extends DomainException {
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
  ): StandardBomWeightRepeated {
    return new StandardBomWeightRepeated(
      `Material ${materialId} of component ${componentId} is weighed twice`,
      componentId,
      materialId,
    );
  }
}
