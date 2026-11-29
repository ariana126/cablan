import { Identity } from '@framework/domain';

export class MoveProductFolderCommand {
  constructor(
    public readonly folderId: Identity,
    /** The folder to move it into — `null` for the root. */
    public readonly parentId: Identity | null,
  ) {}
}
