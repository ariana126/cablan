import { DomainException } from '@framework/domain';

// An attribute is added to a family only with a value for every product it
// has. A 409 `product-family-attribute-values-missing` naming, by their full
// names, the products left without one.
export class ProductFamilyAttributeValuesMissing extends DomainException {
  private constructor(
    public readonly attributeName: string,
    public readonly products: readonly string[],
  ) {
    super(`No "${attributeName}" is given for ${products.length} products`);
  }

  static of(
    attributeName: string,
    products: readonly string[],
  ): ProductFamilyAttributeValuesMissing {
    return new ProductFamilyAttributeValuesMissing(attributeName, products);
  }
}
