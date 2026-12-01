import { DomainException } from '@framework/domain';

// Thrown when a material's weight per metre rounds to nothing at 2 decimals
// (issue #143): a sample weight too light for its sample length at
// registration or re-sampling, or a weight rescaled to nothing by a corrected
// sample length. A 400; nothing is changed.
export class MaterialWeightTooSmall extends DomainException {
  private constructor(
    message: string,
    public readonly componentName: string,
    public readonly materialName: string,
  ) {
    super(message);
  }

  public static forLine(
    componentName: string,
    materialName: string,
  ): MaterialWeightTooSmall {
    return new MaterialWeightTooSmall(
      `The weight per metre of material ${materialName} of component ${componentName} rounds to nothing`,
      componentName,
      materialName,
    );
  }
}
