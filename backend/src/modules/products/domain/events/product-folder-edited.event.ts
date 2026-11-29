import { DomainEvent } from '@framework/domain';

/** A folder's own name and/or code changed (at least one of the two pairs differs). */
export class ProductFolderEdited implements DomainEvent {
  constructor(
    public readonly folderId: string,
    public readonly previousName: string,
    public readonly newName: string,
    public readonly previousCode: string,
    public readonly newCode: string,
  ) {}
}
