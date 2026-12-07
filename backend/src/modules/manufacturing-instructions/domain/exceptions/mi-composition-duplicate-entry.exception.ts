import { DomainException } from '@framework/domain';

// Thrown when the System Admin's correction of an MI's composition
// (issue #136) would hold a component twice in the MI, or a material
// twice in one component — by an addition or a replacement. A 400
// `mi-composition-duplicate-entry`: the request's own content is wrong.
// `materialName` is `null` for a component held twice.
export class MiCompositionDuplicateEntry extends DomainException {
  private constructor(
    message: string,
    public readonly componentName: string,
    public readonly materialName: string | null,
  ) {
    super(message);
  }

  public static forComponent(
    componentName: string,
  ): MiCompositionDuplicateEntry {
    return new MiCompositionDuplicateEntry(
      `Component ${componentName} would be in the manufacturing instruction twice`,
      componentName,
      null,
    );
  }

  public static forMaterial(
    componentName: string,
    materialName: string,
  ): MiCompositionDuplicateEntry {
    return new MiCompositionDuplicateEntry(
      `Material ${materialName} would be in component ${componentName} twice`,
      componentName,
      materialName,
    );
  }
}
