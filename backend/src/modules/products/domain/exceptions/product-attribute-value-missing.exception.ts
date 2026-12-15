import { DomainException } from '@framework/domain';

// A product takes a value for every attribute of its family: the first one
// without, in tree order. A 400 `product-attribute-value-missing`.
export class ProductAttributeValueMissing extends DomainException {
  private constructor(public readonly attributeName: string) {
    super(`No value is given for the attribute "${attributeName}"`);
  }

  static of(attributeName: string): ProductAttributeValueMissing {
    return new ProductAttributeValueMissing(attributeName);
  }
}
