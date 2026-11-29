import { DomainEvent } from '@framework/domain';

import { ProductComponentSnapshot } from './product-component.snapshot';

export class ProductRegistered implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly name: string,
    public readonly components: readonly ProductComponentSnapshot[],
    public readonly code: string,
    /** The folder it was registered in — `null` for the root. */
    public readonly folderId: string | null,
    public readonly fullName: string,
    public readonly fullCode: string,
  ) {}
}
