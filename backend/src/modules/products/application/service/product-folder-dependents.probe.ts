import {
  DependentRecord,
  DependentsProbe,
  RecordDependencies,
  RecordReference,
} from '@framework/application';
import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';

import { ProductTree } from './product-tree';

/**
 * What locks a folder of the product tree (issue #94, the product tree): a
 * folder is in use while any product below it, at any depth, is. Nothing
 * references a folder directly — standard BOMs reference products — so this
 * probe asks the framework what references each product below, through the
 * other modules' probes, and answers one `product-in-use` per product in use
 * (by its full name) and that product's own dependents (its standard BOMs).
 *
 * It answers only for `ProductFolder`, so asking the framework about a
 * product never comes back here. Deleting a folder is held to a stricter
 * rule — no product at all below it — which is `DeleteProductFolderHandler`'s,
 * not this probe's: a probe cannot tell an edit from a delete.
 */
@Injectable()
export class ProductFolderDependentsProbe extends DependentsProbe {
  constructor(
    private readonly tree: ProductTree,
    private readonly recordDependencies: RecordDependencies,
  ) {
    super();
  }

  async dependentsOf(
    reference: RecordReference,
  ): Promise<readonly DependentRecord[]> {
    if (reference.type !== 'ProductFolder') {
      return [];
    }
    const products = await this.tree.productsBelow(
      Identity.fromString(reference.id),
    );
    const dependents: DependentRecord[] = [];
    for (const product of products) {
      const ofProduct = await this.recordDependencies.dependentsOf({
        type: 'Product',
        id: product.id.asString(),
      });
      if (ofProduct.length === 0) {
        continue;
      }
      dependents.push({ kind: 'product-in-use', name: product.fullName() });
      for (const { kind, count, names } of ofProduct) {
        dependents.push(
          ...names.map((name) => ({ kind, name })),
          ...Array.from({ length: count - names.length }, () => ({
            kind,
            name: null,
          })),
        );
      }
    }
    return dependents;
  }
}
