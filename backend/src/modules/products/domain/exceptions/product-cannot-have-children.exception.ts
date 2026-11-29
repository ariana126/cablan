import { DomainException } from '@framework/domain';

// A product is always a leaf of the product tree: nothing may be placed in
// it. A 409 `product-cannot-have-children` carrying `productId`.
export class ProductCannotHaveChildren extends DomainException {
  private constructor(public readonly productId: string) {
    super(`Product ${productId} is not a folder: nothing can be placed in it`);
  }

  static of(productId: string): ProductCannotHaveChildren {
    return new ProductCannotHaveChildren(productId);
  }
}
