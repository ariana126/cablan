import { DomainEvent } from '@framework/domain';

import type { ProductNamingValue } from '../value/product-naming.vo';

/**
 * A product's own name, code and/or naming changed (the product tree added
 * the code, issue #141 the naming — `'path'` or `'manual'`): at least one of
 * the three pairs differs. Its full name and code follow, but they are not
 * the product's own segment and are not recorded here.
 */
export class ProductRenamed implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousName: string,
    public readonly newName: string,
    public readonly previousCode: string,
    public readonly newCode: string,
    public readonly previousNaming: ProductNamingValue,
    public readonly naming: ProductNamingValue,
  ) {}
}
