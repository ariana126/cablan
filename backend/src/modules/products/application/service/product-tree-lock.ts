import { Identity } from '@framework/domain';

/**
 * The locks that keep the product tree's rules true under concurrent writes,
 * each held until the caller's unit of work commits or rolls back — so call
 * it inside one. Bound in infrastructure (Postgres advisory locks).
 *
 * Every write takes the **structure** lock first, before it reads anything:
 * shared by the writes that derive a full name from the tree as it stands
 * (registering a folder, registering, editing or deleting a product),
 * exclusive by the writes that change what full names below a folder are
 * (editing, moving and deleting a folder). So no product is given a full
 * name from a path a folder edit is rewriting, and no folder edit rewrites a
 * product another request is writing. The per-parent locks come after, for
 * the sibling namespace.
 */
export abstract class ProductTreeLock {
  abstract lockStructureShared(): Promise<void>;

  abstract lockStructureExclusive(): Promise<void>;

  /**
   * The children of each parent (`null` for the root): every write adding a
   * folder or product under a parent, or renaming, re-coding or deleting one
   * there, takes its parent's, so the shared sibling namespace is checked
   * and written by one request at a time. Taken in one fixed order whatever
   * the order given, each once, so two callers never deadlock.
   */
  abstract lockParents(parentIds: readonly (Identity | null)[]): Promise<void>;
}
