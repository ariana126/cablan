import { DomainEvent } from '@framework/domain';

import { ProductComponentSnapshot } from './product-component.snapshot';

// A snapshot of the product as it stood when deleted — its name, its place in
// the product tree and its whole composition — so a subscriber (e.g.
// audit-logging) can show what was removed.
export class ProductDeleted implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly name: string,
    public readonly components: readonly ProductComponentSnapshot[],
    /** `null` only for a product not yet carried over into the tree. */
    public readonly code: string | null,
    public readonly fullName: string,
    /** `null` as `code` is. */
    public readonly fullCode: string | null,
  ) {}
}
