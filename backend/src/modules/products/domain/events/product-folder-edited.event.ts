import { DomainEvent } from '@framework/domain';

/**
 * A folder's code was changed by a person. Its name is its family's or
 * value's, and making, renaming and removing it is the system's: none of that
 * is an event.
 */
export class ProductFolderEdited implements DomainEvent {
  constructor(
    public readonly folderId: string,
    public readonly previousCode: string,
    public readonly newCode: string,
  ) {}
}
