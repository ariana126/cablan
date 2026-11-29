import { DomainEvent } from '@framework/domain';

/**
 * A product's full name and/or code changed because a folder above it was
 * renamed, re-coded or moved — its identity as people read it changed though
 * the product itself was not edited. `causedByFolderId` is that folder.
 */
export class ProductFullNameChanged implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousFullName: string,
    public readonly newFullName: string,
    public readonly previousFullCode: string,
    public readonly newFullCode: string,
    public readonly causedByFolderId: string,
  ) {}
}
