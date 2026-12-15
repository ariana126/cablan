import { ApplicationException } from '@framework/application';

// Attribute names are unique. A 409 `product-attribute-name-taken` carrying
// `name` (`takenName` here, as `name` would shadow `Error.name`).
export class ProductAttributeNameTaken extends ApplicationException {
  private constructor(public readonly takenName: string) {
    super(`A product attribute is already named "${takenName}"`);
  }

  static of(takenName: string): ProductAttributeNameTaken {
    return new ProductAttributeNameTaken(takenName);
  }
}
