import { EntityRepository, Identity } from '@framework/domain';

import { Product } from '../product.aggregate';

export abstract class ProductRepository extends EntityRepository<Product> {
  /** Every product, in the order they were registered. */
  abstract list(): Promise<Product[]>;

  /** The products directly in folder `folderId` — at the root when `null`. */
  abstract inFolder(folderId: Identity | null): Promise<Product[]>;

  /** The products directly in any of these folders. */
  abstract inFolders(folderIds: readonly Identity[]): Promise<Product[]>;

  /**
   * The products of these families, in the order they were registered — the
   * order a change of the classification gives out codes in.
   */
  abstract inFamilies(familyIds: readonly Identity[]): Promise<Product[]>;

  /** How many products each family has, by its id; one without any is absent. */
  abstract countByFamily(): Promise<ReadonlyMap<string, number>>;

  /**
   * Holds these products' rows against a snapshot being taken of them
   * (`lockForSnapshot`) until the caller's unit of work ends — what every
   * edit and delete of a product, and every change of the classification or a
   * folder's code that reaches one, takes before it asks what references them. An MI registered
   * meanwhile then either commits first (and is seen as a dependent) or
   * waits and copies the edited product.
   */
  abstract lockForEdit(productIds: readonly Identity[]): Promise<void>;

  /**
   * Holds the product's row against an edit (`lockForEdit`) until the
   * caller's unit of work ends — what another module's snapshot of the
   * product (an MI's) takes before it reads the product.
   */
  abstract lockForSnapshot(productId: Identity): Promise<void>;

  /** The product whose full name is `fullName`, if any — full names are unique. */
  abstract findByFullName(fullName: string): Promise<Product | null>;

  /** The products having any of these full names. */
  abstract withFullNames(fullNames: readonly string[]): Promise<Product[]>;

  /**
   * Hard delete: the handler refuses a product an MI references, so the row
   * is removed outright rather than kept behind a flag.
   */
  abstract delete(product: Product): Promise<void>;
}
