import { Identity } from '@framework/domain';

/**
 * The locks that keep the product tree's rules true under concurrent writes,
 * each held until the caller's unit of work commits or rolls back — so call
 * it inside one. Bound in infrastructure (Postgres advisory locks).
 *
 * Every write takes the **structure** lock first, before it reads anything:
 * exclusive by whatever makes or removes folders or rewrites full names and
 * codes (registering, classifying and deleting a product, every write of a
 * family or attribute, a folder's code), shared by the edit of one product. So no
 * product is placed in a folder another request is removing, and no change of
 * the classification rewrites a product another request is writing. An edit
 * takes the per-parent lock next, for the codes beside it.
 *
 * Registering a temporary product, and switching that registration on or off,
 * take it exclusive too: no `TMP-<n>` number is given twice, and none is
 * registered after the switch-off.
 */
export abstract class ProductTreeLock {
  abstract lockStructureShared(): Promise<void>;

  abstract lockStructureExclusive(): Promise<void>;

  /**
   * The children of each parent (`null` for the root), so the codes there are
   * checked and written by one request at a time. Taken in one fixed order whatever
   * the order given, each once, so two callers never deadlock.
   */
  abstract lockParents(parentIds: readonly (Identity | null)[]): Promise<void>;
}
