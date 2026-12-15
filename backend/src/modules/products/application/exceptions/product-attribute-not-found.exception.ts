import { ApplicationException } from '@framework/application';

// No product attribute has this id, or the family it was asked of doesn't have
// it. A 404 `product-attribute-not-found` carrying `attributeId`.
export class ProductAttributeNotFound extends ApplicationException {
  private constructor(public readonly attributeId: string) {
    super(`No product attribute has the id ${attributeId}`);
  }

  static withId(attributeId: string): ProductAttributeNotFound {
    return new ProductAttributeNotFound(attributeId);
  }
}
