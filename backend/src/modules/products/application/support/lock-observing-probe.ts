import { DependentsProbe } from '@framework/application';
import { DependentRecord, RecordReference } from '@framework/application';
import { Identity } from '@framework/domain';

import { InMemoryProductRepository } from './in-memory-product-repository';

/**
 * A `DependentsProbe` for unit specs that references nothing, but notes which
 * products were locked for edit at the moment each question was asked — so a
 * spec can tell a handler locks its products *before* it asks what
 * references them. Not wired into any module.
 */
export class LockObservingProbe extends DependentsProbe {
  /** The products locked for edit when the probe was first asked. */
  lockedWhenFirstAsked: readonly Identity[] | null = null;

  constructor(private readonly products: InMemoryProductRepository) {
    super();
  }

  dependentsOf(
    _reference: RecordReference,
  ): Promise<readonly DependentRecord[]> {
    this.lockedWhenFirstAsked ??= [...this.products.lockedForEdit];
    return Promise.resolve([]);
  }
}
