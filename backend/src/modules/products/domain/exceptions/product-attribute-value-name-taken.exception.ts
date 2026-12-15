import { DomainException } from '@framework/domain';

// A value's name is unique within its attribute. A 409
// `product-attribute-value-name-taken` carrying `name` (`takenName` here, as
// `name` would shadow `Error.name`).
export class ProductAttributeValueNameTaken extends DomainException {
  private constructor(public readonly takenName: string) {
    super(`The attribute already has a value named "${takenName}"`);
  }

  static of(name: string): ProductAttributeValueNameTaken {
    return new ProductAttributeValueNameTaken(name);
  }
}
