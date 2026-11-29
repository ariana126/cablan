import { DomainEvent } from '@framework/domain';

/** A folder was deleted — one per folder of a deleted subtree. */
export class ProductFolderDeleted implements DomainEvent {
  constructor(
    public readonly folderId: string,
    /** `null` for a folder that was at the root. */
    public readonly parentId: string | null,
    public readonly name: string,
    public readonly code: string,
    public readonly fullName: string,
  ) {}
}
