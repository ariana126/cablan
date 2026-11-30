import { DomainEvent } from '@framework/domain';

import type { ProductNamingValue } from '../value/product-naming.vo';
import { ProductComponentSnapshot } from './product-component.snapshot';

/**
 * The System Admin's correction of a product's composition (issue #136):
 * components or materials added or replaced, nothing removed. One event per
 * edit — a name corrected in the same edit rides along as
 * `previousName`/`newName` (equal when the name did not change), and so does
 * its naming (issue #141, `previousNaming`/`naming`), so the edit is one
 * audit entry. Recorded instead of `ProductRenamed` (but for a code change
 * in the same edit), `ProductComponentsReordered` and
 * `ProductComponentsUpdated`.
 */
export class ProductCompositionCorrected implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previous: readonly ProductComponentSnapshot[],
    public readonly current: readonly ProductComponentSnapshot[],
    public readonly previousName: string,
    public readonly newName: string,
    public readonly previousNaming: ProductNamingValue,
    public readonly naming: ProductNamingValue,
  ) {}
}
