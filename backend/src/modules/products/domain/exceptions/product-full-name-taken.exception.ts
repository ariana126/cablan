import { DomainException } from '@framework/domain';

// A product's full name is unique in the whole system, whatever its family or
// place. A 409 `product-full-name-taken` carrying `fullName`, for the
// registration or edit of one product; a change of the classification answers
// `ProductFullNamesClash`. The unique constraint on `product.full_name` is the
// backstop.
export class ProductFullNameTaken extends DomainException {
  private constructor(public readonly fullName: string) {
    super(`Another product's full name is already "${fullName}"`);
  }

  static of(fullName: string): ProductFullNameTaken {
    return new ProductFullNameTaken(fullName);
  }
}
