import { EntityRepository, Identity } from '@framework/domain';

import { ProductFolder } from '../product-folder.aggregate';
import { TreePath } from '../value/tree-path.vo';

export abstract class ProductFolderRepository extends EntityRepository<ProductFolder> {
  abstract list(): Promise<ProductFolder[]>;

  /** The folders directly under `parentId` — the root's when `null`. */
  abstract childrenOf(parentId: Identity | null): Promise<ProductFolder[]>;

  /**
   * The path from the root down to the folder, the folder itself included —
   * where a node placed in it sits.
   */
  abstract pathTo(folderId: Identity): Promise<TreePath>;

  /**
   * The folder and every folder below it, at any depth, each before its
   * parent (deepest first) — the order a subtree is deleted in. Empty for an
   * unknown folder.
   */
  abstract subtreeOf(folderId: Identity): Promise<ProductFolder[]>;

  /** Hard delete of one (empty) folder; dispatches its released events. */
  abstract delete(folder: ProductFolder): Promise<void>;
}
