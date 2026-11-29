import { Identity } from '@framework/domain';

export class GetProductFolderDeletionQuery {
  constructor(public readonly folderId: Identity) {}
}
