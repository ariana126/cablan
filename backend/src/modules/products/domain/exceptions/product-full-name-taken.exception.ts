import { DomainException } from '@framework/domain';

// A product's full name — its folders' names and its own, joined by spaces —
// is unique across the whole tree: since names may contain spaces, two
// different paths can spell one full name. A 409 `product-full-name-taken`
// carrying `fullName`, checked after the sibling name and code. The check is
// `ProductTreePlacement.assertFullNameFree`, run under the parents' locks;
// across *different* parents nothing locks both, so the unique index on
// `product.full_name` is what finally enforces it.
export class ProductFullNameTaken extends DomainException {
  private constructor(public readonly fullName: string) {
    super(`Another product's full name is already "${fullName}"`);
  }

  static of(fullName: string): ProductFullNameTaken {
    return new ProductFullNameTaken(fullName);
  }
}
