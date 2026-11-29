import { DomainEvent } from '@framework/domain';

/** A folder was added to the product tree, at the root when `parentId` is `null`. */
export class ProductFolderRegistered implements DomainEvent {
  constructor(
    public readonly folderId: string,
    public readonly parentId: string | null,
    public readonly name: string,
    public readonly code: string,
    public readonly fullName: string,
    public readonly fullCode: string,
  ) {}
}
