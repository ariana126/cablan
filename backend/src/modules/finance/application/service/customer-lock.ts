import { UnitOfWork } from '@framework/application';

/** The lock key of one customer (design §5.8): every write settling or unsettling its obligations shares it. */
export function customerLockKey(detailCode: string): string {
  return `finance:customer:${detailCode}`;
}

/**
 * Runs `work` in one unit of work holding the lock of every customer in
 * `detailCodes` (design §5.8) — a transaction-scoped advisory lock each,
 * taken one after another in sorted order so two writes locking the same
 * two customers never deadlock — or in a plain unit of work when there is
 * none to lock.
 */
export function exclusivelyForCustomers<T>(
  unitOfWork: UnitOfWork,
  detailCodes: readonly (string | null)[],
  work: () => Promise<T>,
): Promise<T> {
  const codes = [
    ...new Set(detailCodes.filter((code): code is string => code !== null)),
  ].toSorted((left, right) => left.localeCompare(right, 'en'));
  if (codes.length === 0) return unitOfWork.run(work);
  // The first code's lock is taken first: nest the work inside the last's.
  let locked = work;
  for (const code of codes.toReversed()) {
    const inner = locked;
    locked = () => unitOfWork.runExclusively(customerLockKey(code), inner);
  }
  return locked();
}
