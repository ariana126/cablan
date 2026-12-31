import { ApplicationException } from '@framework/application';

// Only a product without a family is classified; one that has a family keeps
// it. A 409 `product-already-classified` carrying `productId`.
export class ProductAlreadyClassified extends ApplicationException {
  private constructor(public readonly productId: string) {
    super(`Product ${productId} already has a family`);
  }

  static of(productId: string): ProductAlreadyClassified {
    return new ProductAlreadyClassified(productId);
  }
}
