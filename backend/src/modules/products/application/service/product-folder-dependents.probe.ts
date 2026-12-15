import {
  DependentRecord,
  DependentsProbe,
  RecordDependencies,
  RecordReference,
} from '@framework/application';
import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';

import { dependentsThroughProducts } from './dependents-through-products';
import { ProductTree } from './product-tree';

/**
 * What locks a folder of the product tree (issue #94, the product tree): a
 * folder is in use while any product below it, at any depth, is. Nothing
 * references a folder directly — MIs reference products — so this probe
 * asks the framework what references each product below, through the other
 * modules' probes, and answers one `product-in-use` per product in use (by
 * its full name) and that product's own dependents (its MIs).
 *
 * It answers only for `ProductFolder`, so asking the framework about a
 * product never comes back here.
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
    return dependentsThroughProducts(products, this.recordDependencies);
  }
}
