import { DomainException } from '@framework/domain';

// Reordering a family's tree walks every allowed combination of the levels
// that change place; past the cap it is refused rather than left to run. A
// 409 `product-family-structure-too-large`.
export class ProductFamilyStructureTooLarge extends DomainException {
  private constructor(public readonly limit: number) {
    super(`The family allows more than ${limit} combinations to reorder`);
  }

  static over(limit: number): ProductFamilyStructureTooLarge {
    return new ProductFamilyStructureTooLarge(limit);
  }
}
