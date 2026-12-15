import { DomainEvent } from '@framework/domain';

import type { ProductNaming } from '../value/product-naming.vo';

/**
 * A person changed a product's full name, its own code and/or how it is named:
 * at least one of the three pairs differs.
 */
export class ProductRenamed implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousName: string,
    public readonly newName: string,
    /** Empty for a product that had none. */
    public readonly previousCode: string,
    public readonly newCode: string,
    public readonly previousNaming: ProductNaming,
    public readonly naming: ProductNaming,
  ) {}
}
