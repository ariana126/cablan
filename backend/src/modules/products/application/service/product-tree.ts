import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { Product } from '@products/domain/product.aggregate';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import {
  ProductTreePlacement,
  TreeCandidate,
  TreeSibling,
} from '@products/domain/service/product-tree-placement';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

/** A product below a changed folder, and where the change puts it. */
export interface ProductRelocation {
  readonly product: Product;
  readonly location: TreePath;
  readonly fullName: string;
  readonly fullCode: string;
}

/**
 * The relocations that change a product's full name or code — the only
 * products a folder edit or move needs to save.
 */
export function changedOnly(
  relocations: readonly ProductRelocation[],
): ProductRelocation[] {
  return relocations.filter(
    ({ product, fullName, fullCode }) =>
      product.fullName() !== fullName || product.fullCode() !== fullCode,
  );
}

/**
 * The product tree as the write handlers read it: folders and products live
 * in two aggregates, and the rules spanning them — the shared sibling
 * namespace, unique full names, a product never a parent — are checked here,
 * by the handlers, under the parents' locks (`ProductTreeLock`).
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

  /**
   * Where a node placed in `folderId` sits: the root for `null`, else the
   * folder's path. A product is refused as `ProductCannotHaveChildren`,
   * anything else unknown as `ProductFolderNotFound`.
   */
  async locationIn(folderId: Identity | null): Promise<TreePath> {
    if (folderId === null) {
      return TreePath.root();
    }
    if ((await this.folders.find(folderId)) !== null) {
      return this.folders.pathTo(folderId);
    }
    const product = await this.products.find(folderId);
    if (product !== null) {
      ProductTreePlacement.refuseAsParent({ id: product.id.asString() });
    }
    throw ProductFolderNotFound.withId(folderId.asString());
  }

  /**
   * Where a folder moving to `destinationId` (the root for `null`) comes
   * from and goes to — its parent's path and the destination's, read in one
   * call so the two always belong to this folder's move.
   */
  async movePaths(
    folder: ProductFolder,
    destinationId: Identity | null,
  ): Promise<{ origin: TreePath; destination: TreePath }> {
    const destination = await this.locationIn(destinationId);
    const origin = await this.locationIn(folder.parentId());
    return { origin, destination };
  }

  /**
   * Refuses `candidate`'s name, then its code — unless it keeps the one it
   * has, and gives none — when a folder or product under `parentId` (the
   * root for `null`) other than itself has it.
   */
  async assertFree(
    parentId: Identity | null,
    candidate: TreeCandidate,
  ): Promise<void> {
    ProductTreePlacement.assertFree(await this.childrenOf(parentId), candidate);
  }

  /**
   * The code a node placed under `parentId` (the root for `null`) gets: the
   * smallest free one there (issue #148), `ProductTreeParentFull` when none
   * is. Its name is checked first, so a node clashing on its name is refused
   * for that. To be called under the parent's lock: two nodes placed there
   * at once would otherwise be given one code.
   */
  async codeFor(
    parentId: Identity | null,
    node: Omit<TreeCandidate, 'code'>,
  ): Promise<TreeNodeCode> {
    const siblings = await this.childrenOf(parentId);
    ProductTreePlacement.assertFree(siblings, node);
    return ProductTreePlacement.smallestFreeCode(
      siblings,
      parentId?.asString() ?? null,
      node.id,
    );
  }

  /** The folders and products directly under `parentId`. */
  private async childrenOf(parentId: Identity | null): Promise<TreeSibling[]> {
    const folders = await this.folders.childrenOf(parentId);
    const products = await this.products.inFolder(parentId);
    return [
      ...folders.map((folder) => ({
        kind: 'folder' as const,
        ...folder.asSegment(),
      })),
      ...products.map((product) => ({
        kind: 'product' as const,
        id: product.id.asString(),
        name: ProductTree.siblingNameOf(product.name()),
        // A product not yet carried over has no code, so clashes with none.
        code: product.code()?.asString() ?? '',
      })),
    ];
  }

  /**
   * Refuses `fullName` when a product other than those in `except` has it
   * (R4, `ProductTreePlacement.assertFullNameFree`).
   */
  async assertFullNameFree(
    fullName: string,
    except: readonly Identity[] = [],
  ): Promise<void> {
    const holder = await this.products.findByFullName(fullName);
    ProductTreePlacement.assertFullNameFree(
      fullName,
      holder === null ? null : { id: holder.id.asString() },
      except.map((id) => id.asString()),
    );
  }

  /** Every product below the folder, at any depth. */
  async productsBelow(folderId: Identity): Promise<Product[]> {
    const subtree = await this.folders.subtreeOf(folderId);
    return this.products.inFolders(subtree.map((folder) => folder.id));
  }

  /**
   * Every product below `folderId`, at any depth, with where it sits once
   * the folder itself sits at `folderLocation` (its path, itself included,
   * as the edit or move leaves it). Changes nothing.
   */
  async relocationsBelow(
    folderId: Identity,
    folderLocation: TreePath,
  ): Promise<ProductRelocation[]> {
    const subtree = await this.folders.subtreeOf(folderId);
    const locations = new Map<string, TreePath>([
      [folderId.asString(), folderLocation],
    ]);
    // Deepest first, reversed: each folder after its parent.
    for (const folder of subtree.toReversed()) {
      const parentId = folder.parentId();
      const parentLocation =
        parentId === null ? undefined : locations.get(parentId.asString());
      if (!folder.id.equals(folderId) && parentLocation !== undefined) {
        locations.set(
          folder.id.asString(),
          parentLocation.extendedWith(folder.asSegment()),
        );
      }
    }
    const products = await this.products.inFolders(
      subtree.map((folder) => folder.id),
    );
    return products.map((product) => {
      const location = locations.get(
        (product.folderId() as Identity).asString(),
      ) as TreePath;
      return {
        product,
        location,
        // As it is named: one named by hand keeps its full name (issue #141).
        fullName: product.fullNameAt(location),
        fullCode: location.fullCodeOf(ProductTree.codeOf(product)),
      };
    });
  }

  /**
   * Refuses the first relocation whose full name another product already
   * has and keeps. One relocated product may take the full name another is
   * leaving: path-named products keep their relative paths, so they never
   * clash among themselves. A product named by hand (issue #141) leaves
   * nothing — it keeps its full name — so taking its full name is refused.
   */
  async assertFullNamesFree(
    relocations: readonly ProductRelocation[],
  ): Promise<void> {
    const leaving = relocations
      .filter(({ product, fullName }) => product.fullName() !== fullName)
      .map(({ product }) => product.id);
    for (const relocation of relocations) {
      await this.assertFullNameFree(relocation.fullName, [
        relocation.product.id,
        ...leaving,
      ]);
    }
  }

  /**
   * The name a product holds among its siblings: none (`null`) without a
   * closing phrase (issue #141) — its full name tells it apart instead.
   */
  static siblingNameOf(name: ProductName): string | null {
    return name.isEmpty() ? null : name.asString();
  }

  /** A product below a folder always has a code: only root rows predate the tree. */
  private static codeOf(product: Product): string {
    const code = product.code();
    if (code === null) {
      throw new Error(
        `Product ${product.id.asString()} below a folder has no code`,
      );
    }
    return code.asString();
  }
}
