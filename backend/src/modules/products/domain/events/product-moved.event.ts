import { DomainEvent } from '@framework/domain';

/**
 * A product was moved to another folder of the product tree (`null` for the
 * root), its full name and code before and after — and its own code, which
 * its new folder gave it (issue #148) and may be the one it had.
 */
export class ProductMoved implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousFolderId: string | null,
    public readonly newFolderId: string | null,
    public readonly previousFullName: string,
    public readonly newFullName: string,
    public readonly previousFullCode: string,
    public readonly newFullCode: string,
    /** Empty for a product that had none, not yet carried over into the tree. */
    public readonly previousCode: string,
    public readonly newCode: string,
  ) {}
}
