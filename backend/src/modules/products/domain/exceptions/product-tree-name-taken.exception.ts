import { DomainException } from '@framework/domain';

// Folders and products under one parent (or at the root) share one namespace:
// no two of them may have the same name. A 409 `product-tree-name-taken`
// carrying `name`. Checked before the code, so a node clashing on both reads
// as a name clash. The field is `takenName`, not `name`, which would shadow
// `Error.name`.
export class ProductTreeNameTaken extends DomainException {
  private constructor(public readonly takenName: string) {
    super(`Another folder or product here is already named "${takenName}"`);
  }

  static of(name: string): ProductTreeNameTaken {
    return new ProductTreeNameTaken(name);
  }
}
