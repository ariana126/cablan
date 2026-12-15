import { DomainEvent } from '@framework/domain';

export class ProductRegistered implements DomainEvent {
  constructor(
    public readonly productId: string,
    /** Its full name: a product has no other. */
    public readonly name: string,
    public readonly code: string,
    /** The folder it was registered in — `null` for the root. */
    public readonly folderId: string | null,
    public readonly fullName: string,
    public readonly fullCode: string,
  ) {}
}
