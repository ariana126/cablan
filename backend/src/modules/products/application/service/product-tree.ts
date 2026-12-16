import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { Product } from '@products/domain/product.aggregate';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import {
  ProductTreePlacement,
  TreeSibling,
} from '@products/domain/service/product-tree-placement';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

/** A place in the tree for a new product, and the folders it still lacks. */
export interface PlaceInTree {
  readonly location: TreePath;
  readonly code: TreeNodeCode;
  /** Not saved yet, each after its parent. */
  readonly missingFolders: readonly ProductFolder[];
}

/**
 * The product tree as the write handlers read it: folders and products are
 * two aggregates, and what spans them — codes shared among siblings, unique
 * full names, a folder existing for the products below it — is asked here,
 * under the locks (`ProductTreeLock`).
 */
@Injectable()
export class ProductTree {
  constructor(
    private readonly folders: ProductFolderRepository,
    private readonly products: ProductRepository,
  ) {}

  /** The folder with this id, or `ProductFolderNotFound`. */
  async folderWithId(folderId: Identity): Promise<ProductFolder> {
    const folder = await this.folders.find(folderId);
    if (folder === null) {
      throw ProductFolderNotFound.withId(folderId.asString());
    }
    return folder;
  }

  /** Where what is in `folderId` sits: the folder's path, the root for `null`. */
  async locationIn(folderId: Identity | null): Promise<TreePath> {
    if (folderId === null) {
      return TreePath.root();
    }
    const folder = await this.folderWithId(folderId);
    return this.folders.pathTo(folder.id);
  }

  /**
   * The place at the end of the folders called `names`, from the root down: a
   * folder there by that name is used, the others are made, each coded the
   * smallest free one under its parent, as the product is (issue #148).
   * `ProductTreeParentFull` where none is. Saves nothing.
   */
  async placeFor(names: readonly TreeNodeName[]): Promise<PlaceInTree> {
    const missingFolders: ProductFolder[] = [];
    let location = TreePath.root();
    for (const name of names) {
      const parentId = location.folderId();
      // A folder just made holds nothing.
      const existing =
        missingFolders.length > 0
          ? []
          : await this.folders.childrenOf(parentId);
      const found = existing.find((each) => each.name().equals(name));
      const folder =
        found ??
        ProductFolder.make(
          parentId,
          name,
          ProductTreePlacement.smallestFreeCode(
            missingFolders.length > 0 ? [] : await this.childrenOf(parentId),
            parentId?.asString() ?? null,
          ),
        );
      if (found === undefined) {
        missingFolders.push(folder);
      }
      location = location.extendedWith(folder.asSegment());
    }
    return {
      location,
      missingFolders,
      code: await this.codeIn(location.folderId()),
    };
  }

  /** The smallest free code under `parentId` (the root for `null`). */
  async codeIn(parentId: Identity | null): Promise<TreeNodeCode> {
    return ProductTreePlacement.smallestFreeCode(
      await this.childrenOf(parentId),
      parentId?.asString() ?? null,
    );
  }

  /** Refuses `code` for the node `id` when another under `parentId` has it. */
  async assertCodeFree(
    parentId: Identity | null,
    id: Identity,
    code: TreeNodeCode,
  ): Promise<void> {
    ProductTreePlacement.assertCodeFree(
      await this.childrenOf(parentId),
      id.asString(),
      code.asString(),
    );
  }

  /** Refuses `fullName` when a product other than `id` has it. */
  async assertFullNameFree(fullName: string, id?: Identity): Promise<void> {
    const holder = await this.products.findByFullName(fullName);
    ProductTreePlacement.assertFullNameFree(
      fullName,
      holder === null ? null : { id: holder.id.asString() },
      id?.asString(),
    );
  }

  /** The highest `n` of the `TMP-<n>` codes held anywhere, 0 for none. */
  async highestTemporaryNumber(): Promise<number> {
    const folders = await this.folders.list();
    const products = await this.products.list();
    const numbers = [...folders, ...products].map(
      (node) => node.code()?.temporaryNumber() ?? 0,
    );
    return Math.max(0, ...numbers);
  }

  /** Every product below the folder, at any depth. */
  async productsBelow(folderId: Identity): Promise<Product[]> {
    const subtree = await this.folders.subtreeOf(folderId);
    return this.products.inFolders(subtree.map((folder) => folder.id));
  }

  /**
   * Removes the folder `folderId` if nothing is left in it, then its parent
   * likewise, up to the root: a folder is there for the products below it.
   */
  async pruneFrom(folderId: Identity | null): Promise<void> {
    let id = folderId;
    while (id !== null) {
      const children = await this.childrenOf(id);
      if (children.length > 0) {
        return;
      }
      const folder = await this.folderWithId(id);
      await this.folders.delete(folder);
      id = folder.parentId();
    }
  }

  /** The folders and products directly under `parentId`. */
  private async childrenOf(parentId: Identity | null): Promise<TreeSibling[]> {
    const folders = await this.folders.childrenOf(parentId);
    const products = await this.products.inFolder(parentId);
    return [
      ...folders.map((folder) => folder.asSegment()),
      ...products.map((product) => ({
        id: product.id.asString(),
        // A product not yet carried over has no code, so clashes with none.
        code: product.code()?.asString() ?? '',
      })),
    ];
  }
}
