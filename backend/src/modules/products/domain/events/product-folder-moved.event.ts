import { DomainEvent } from '@framework/domain';

/**
 * A folder, with everything below it, was moved to another parent. The
 * parents are `null` for the root, and named by their full names (empty for
 * the root) for the audit trail.
 */
export class ProductFolderMoved implements DomainEvent {
  constructor(
    public readonly folderId: string,
    public readonly previousParentId: string | null,
    public readonly newParentId: string | null,
    public readonly previousParentFullName: string,
    public readonly newParentFullName: string,
  ) {}
}
