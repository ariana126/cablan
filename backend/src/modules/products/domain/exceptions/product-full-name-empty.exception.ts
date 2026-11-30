import { DomainException } from '@framework/domain';

// Issue #141: a product's full name is never empty — a path-named product
// at the root without a closing phrase, or a manually named one with no
// name. The request's own defect, on its `name`: a 400 `validation-error`
// on field `name`, the shape the validation pipe gives an empty name.
export class ProductFullNameEmpty extends DomainException {
  private constructor() {
    super('A product must have a full name');
  }

  static create(): ProductFullNameEmpty {
    return new ProductFullNameEmpty();
  }
}
