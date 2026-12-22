import { UnitOfWork } from '@framework/application';

/** The lock key of one customer (design §5.8): every write settling or unsettling its obligations shares it. */
export function customerLockKey(detailCode: string): string {
  return `finance:customer:${detailCode}`;
}

/**
 * The lock key of one sales invoice (area 3b, design §5.4): a save or a
 * removal of its terms, its conversion on a pro-forma and every payment of
 * its obligations share it, so none of them decides on what another is
 * changing.
 */
export function invoiceLockKey(reference: string): string {
  return `finance:invoice:${reference}`;
}

/**
 * Runs `work` in one unit of work holding the lock of every key — a
 * transaction-scoped advisory lock each, each key once, taken one after
 * another in one sorted order whatever they lock, so two writes sharing
 * several of them never deadlock — or in a plain unit of work when there is
 * none to lock.
 */
export function exclusively<T>(
  unitOfWork: UnitOfWork,
  keys: readonly string[],
  work: () => Promise<T>,
): Promise<T> {
  const sorted = [...new Set(keys)].toSorted((left, right) =>
    left.localeCompare(right, 'en'),
  );
  if (sorted.length === 0) return unitOfWork.run(work);
  // The first key's lock is taken first: nest the work inside the last's.
  let locked = work;
  for (const key of sorted.toReversed()) {
    const inner = locked;
    locked = () => unitOfWork.runExclusively(key, inner);
  }
  return locked();
}

/** The lock keys of the customers in `detailCodes`; a `null` is no customer. */
export function customerLockKeys(
  detailCodes: readonly (string | null)[],
): string[] {
  return detailCodes.flatMap((code) =>
    code === null ? [] : [customerLockKey(code)],
  );
}
