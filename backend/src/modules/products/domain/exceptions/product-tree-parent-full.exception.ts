import { DomainException } from '@framework/domain';

// Every code from 01 to 99 is taken under the parent, so nothing more can be
// registered in it or moved into it (issue #148). A 409
// `product-tree-parent-full` carrying `folderId` — `null` for the root.
export class ProductTreeParentFull extends DomainException {
  private constructor(public readonly folderId: string | null) {
    super(
      folderId === null
        ? 'Every code from 01 to 99 is taken at the root of the product tree'
        : `Every code from 01 to 99 is taken in folder ${folderId}`,
    );
  }

  static of(folderId: string | null): ProductTreeParentFull {
    return new ProductTreeParentFull(folderId);
  }
}
