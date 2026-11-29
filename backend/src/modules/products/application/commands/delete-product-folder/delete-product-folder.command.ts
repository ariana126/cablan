import { Identity } from '@framework/domain';

export class DeleteProductFolderCommand {
  constructor(public readonly folderId: Identity) {}
}
