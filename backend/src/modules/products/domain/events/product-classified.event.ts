import { DomainEvent } from '@framework/domain';

import type { ProductNaming } from '../value/product-naming.vo';

/**
 * A product without a family — carried over, or temporary — was given one, and
 * with it a full name, a code and a folder. Its id, and so whatever references
 * it, stays.
 */
export class ProductClassified implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousName: string,
    public readonly fullName: string,
    /** Empty for a product that had none, as `previousFullCode` is. */
    public readonly previousCode: string,
    public readonly code: string,
    public readonly previousFullCode: string,
    public readonly fullCode: string,
    public readonly folderId: string | null,
    public readonly previousNaming: ProductNaming,
    public readonly naming: ProductNaming,
  ) {}
}
