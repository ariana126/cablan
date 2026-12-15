import { DomainException } from '@framework/domain';

// A change of the classification would leave several products with one full
// name. A 409 `product-full-names-clash` naming them all, by the full names
// they have now.
export class ProductFullNamesClash extends DomainException {
  private constructor(public readonly products: readonly string[]) {
    super(`The change would give one full name to: ${products.join(', ')}`);
  }

  static of(products: readonly string[]): ProductFullNamesClash {
    return new ProductFullNamesClash(products);
  }
}
