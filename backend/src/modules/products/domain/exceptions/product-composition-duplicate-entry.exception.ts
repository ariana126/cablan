import { DomainException } from '@framework/domain';

// Thrown when the System Admin's correction of a product's composition
// (issue #136) would hold a component twice in the product, or a material
// twice in one component — by an addition or a replacement. A 400
// `product-composition-duplicate-entry`: the request's own content is wrong.
// `materialName` is `null` for a component held twice.
export class ProductCompositionDuplicateEntry extends DomainException {
  private constructor(
    message: string,
    public readonly componentName: string,
    public readonly materialName: string | null,
  ) {
    super(message);
  }

  public static forComponent(
    componentName: string,
  ): ProductCompositionDuplicateEntry {
    return new ProductCompositionDuplicateEntry(
      `Component ${componentName} would be in the product twice`,
      componentName,
      null,
    );
  }

  public static forMaterial(
    componentName: string,
    materialName: string,
  ): ProductCompositionDuplicateEntry {
    return new ProductCompositionDuplicateEntry(
      `Material ${materialName} would be in component ${componentName} twice`,
      componentName,
      materialName,
    );
  }
}
