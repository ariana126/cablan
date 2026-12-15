import { ApplicationException } from '@framework/application';

// Family names are unique. A 409 `product-family-name-taken` carrying `name`
// (`takenName` here, as `name` would shadow `Error.name`).
export class ProductFamilyNameTaken extends ApplicationException {
  private constructor(public readonly takenName: string) {
    super(`A product family is already named "${takenName}"`);
  }

  static of(takenName: string): ProductFamilyNameTaken {
    return new ProductFamilyNameTaken(takenName);
  }
}
