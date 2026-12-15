import { DomainEvent } from '@framework/domain';

// A snapshot of the product as it stood when deleted — its name and its place
// in the product tree — so a subscriber (e.g. audit-logging) can show what was
// removed.
export class ProductDeleted implements DomainEvent {
  constructor(
    public readonly productId: string,
    /** Its full name: a product has no other. */
    public readonly name: string,
    /** `null` only for a product not yet carried over into the tree. */
    public readonly code: string | null,
    public readonly fullName: string,
    /** `null` as `code` is. */
    public readonly fullCode: string | null,
  ) {}
}
