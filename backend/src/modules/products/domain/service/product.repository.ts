import { EntityRepository, Identity } from '@framework/domain';

import { Product } from '../product.aggregate';

export abstract class ProductRepository extends EntityRepository<Product> {
  abstract list(): Promise<Product[]>;

  /** Whether any product's composition carries one of these materials. */
  abstract anyUsesMaterial(materialIds: readonly Identity[]): Promise<boolean>;

  /** The products directly in folder `folderId` — at the root when `null`. */
  abstract inFolder(folderId: Identity | null): Promise<Product[]>;

  /** The products directly in any of these folders. */
  abstract inFolders(folderIds: readonly Identity[]): Promise<Product[]>;

  /**
   * Holds these products' rows against a snapshot being taken of them
   * (`lockForSnapshot`) until the caller's unit of work ends — what every
   * edit and delete of a product, and every folder edit or move above one,
   * takes before it asks what references them. A standard BOM registered
   * meanwhile then either commits first (and is seen as a dependent) or
   * waits and copies the edited product.
   */
  abstract lockForEdit(productIds: readonly Identity[]): Promise<void>;

  /**
   * Holds the product's row against an edit (`lockForEdit`) until the
   * caller's unit of work ends — what another module's snapshot of the
   * product (a standard BOM's) takes before it reads the product.
   */
  abstract lockForSnapshot(productId: Identity): Promise<void>;

  /** The product whose full name is `fullName`, if any — full names are unique. */
  abstract findByFullName(fullName: string): Promise<Product | null>;

  /**
   * Hard delete: nothing yet references a product, so the row is removed
   * outright rather than kept behind a flag — mirroring `ComponentRepository`
   * and `MaterialRepository`.
   */
  abstract delete(product: Product): Promise<void>;
}
