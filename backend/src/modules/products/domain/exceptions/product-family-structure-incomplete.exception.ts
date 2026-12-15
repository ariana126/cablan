import { DomainException } from '@framework/domain';

// A family with lists for single branches can't change its tree order while a
// branch leads nowhere: what it would allow isn't known yet, so the new order
// would have to invent it. `branches` are where values are still missing, by
// name («مس › 0.52»). A 409 `product-family-structure-incomplete`.
export class ProductFamilyStructureIncomplete extends DomainException {
  private constructor(public readonly branches: readonly string[]) {
    super(`No values are allowed yet after: ${branches.join(', ')}`);
  }

  static at(branches: readonly string[]): ProductFamilyStructureIncomplete {
    return new ProductFamilyStructureIncomplete(branches);
  }
}
