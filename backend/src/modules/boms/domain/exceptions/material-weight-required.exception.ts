import { DomainException } from '@framework/domain';

// Thrown when a daily BOM would hold a material line without a weight where
// one is required (issue #136): every line of a registration or a
// re-sampling, and every line of an edit but one already stored unmeasured
// (a line the System Admin's correction of its product added). A 400: the
// request lacks a weight.
export class MaterialWeightRequired extends DomainException {
  private constructor(
    message: string,
    public readonly componentId: string,
    public readonly componentName: string,
    public readonly materialId: string,
    public readonly materialName: string,
  ) {
    super(message);
  }

  public static forLine(
    componentId: string,
    componentName: string,
    materialId: string,
    materialName: string,
  ): MaterialWeightRequired {
    return new MaterialWeightRequired(
      `Material ${materialName} of component ${componentName} needs a weight`,
      componentId,
      componentName,
      materialId,
      materialName,
    );
  }
}
