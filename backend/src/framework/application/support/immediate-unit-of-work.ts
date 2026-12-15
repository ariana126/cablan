import { UnitOfWork } from '../service/unit-of-work';

// Runs the work as is: the in-memory repositories have no transaction to
// open and nothing runs concurrently. It notes which lock keys were asked
// for, so a spec can tell a command serialises itself, and whether one is
// open, so a fake can tell a lock is taken inside one. Atomicity and the lock
// themselves are proven against Postgres by the integration suite.
export class ImmediateUnitOfWork extends UnitOfWork {
  private readonly keys: string[] = [];
  private depth = 0;
  private snapshots = 0;

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.within(work);
  }

  runExclusively<T>(lockKey: string, work: () => Promise<T>): Promise<T> {
    this.keys.push(lockKey);
    return this.within(work);
  }

  readOnSnapshot<T>(work: () => Promise<T>): Promise<T> {
    this.snapshots += 1;
    return this.within(work);
  }

  /** How many times reads were asked to be put together on one snapshot. */
  snapshotsRead(): number {
    return this.snapshots;
  }

  /**
   * Whether a unit of work is open — what a fake taking a row lock checks, a
   * lock outside one being released as soon as it is taken.
   */
  isOpen(): boolean {
    return this.depth > 0;
  }

  private async within<T>(work: () => Promise<T>): Promise<T> {
    this.depth += 1;
    try {
      return await work();
    } finally {
      this.depth -= 1;
    }
  }

  lockKeysTaken(): string[] {
    return [...this.keys];
  }
}
