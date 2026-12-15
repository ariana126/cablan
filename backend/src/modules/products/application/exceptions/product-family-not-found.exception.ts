import { ApplicationException } from '@framework/application';

// No product family has this id. A 404 `product-family-not-found` carrying
// `familyId`.
export class ProductFamilyNotFound extends ApplicationException {
  private constructor(public readonly familyId: string) {
    super(`No product family has the id ${familyId}`);
  }

  static withId(familyId: string): ProductFamilyNotFound {
    return new ProductFamilyNotFound(familyId);
  }
}
