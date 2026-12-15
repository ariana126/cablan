import { DomainException } from '@framework/domain';

// A manually named product has the name typed, whole, so it can't be empty. A
// 400 `validation-error` on field `name`, the shape the validation pipe gives
// an empty name.
export class ProductFullNameEmpty extends DomainException {
  private constructor() {
    super('A manually named product must have a name');
  }

  static create(): ProductFullNameEmpty {
    return new ProductFullNameEmpty();
  }
}
