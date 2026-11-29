import { ApplicationException } from '@framework/application';

// Issue #137: where a product sits in the product tree is the System
// Admin's to change. A `PATCH /products/:id` whose folder differs from the
// product's current one is a move, and anyone else asking for it is refused
// — mapped to the very 403 `RolesGuard` answers a route's wrong role with,
// since the route itself is open to them for every other edit.
export class ProductMoveNotPermitted extends ApplicationException {
  private constructor(public readonly productId: string) {
    super(`Only the System Admin may move product ${productId}`);
  }

  static of(productId: string): ProductMoveNotPermitted {
    return new ProductMoveNotPermitted(productId);
  }
}
