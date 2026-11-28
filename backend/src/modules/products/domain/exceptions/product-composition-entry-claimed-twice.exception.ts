import { DomainException } from '@framework/domain';

// Thrown when the System Admin's correction of a product's composition (issue
// #136) has two entries stand for one current line — kept by `id` and
// replaced by `replacesId` at once, or replaced twice — for a component, or
// for a material within one component. `entryId` is that line's id. A 400
// `product-composition-entry-claimed-twice`: the request's own content
// contradicts itself.
export class ProductCompositionEntryClaimedTwice extends DomainException {
  private constructor(
    message: string,
    public readonly entryId: string,
  ) {
    super(message);
  }

  public static forComponent(id: string): ProductCompositionEntryClaimedTwice {
    return new ProductCompositionEntryClaimedTwice(
      `Component ${id} of the product is kept or replaced by more than one entry`,
      id,
    );
  }

  public static forMaterial(id: string): ProductCompositionEntryClaimedTwice {
    return new ProductCompositionEntryClaimedTwice(
      `Material ${id} of a component is kept or replaced by more than one entry`,
      id,
    );
  }
}
