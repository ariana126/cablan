import { DomainException } from '@framework/domain';

// A folder cannot be moved into itself or into any folder below it: the tree
// would gain a cycle. A 409 `product-folder-move-into-itself`.
export class ProductFolderMoveIntoItself extends DomainException {
  private constructor(public readonly folderId: string) {
    super(
      `Folder ${folderId} cannot be moved into itself or a folder below it`,
    );
  }

  static of(folderId: string): ProductFolderMoveIntoItself {
    return new ProductFolderMoveIntoItself(folderId);
  }
}
