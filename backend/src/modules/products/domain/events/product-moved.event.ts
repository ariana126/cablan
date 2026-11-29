import { DomainEvent } from '@framework/domain';

/**
 * A product was moved to another folder of the product tree (`null` for the
 * root), its full name and code before and after.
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
  ) {}
}
