import { ApplicationException } from '@framework/application';

// No folder of the product tree has this id — whether it named the folder to
// edit, move or delete, or the folder to place a folder or product in. A 404
// `product-folder-not-found` carrying `folderId`, rather than the generic
// `entity-not-found`, so a client can tell a vanished folder from a
// vanished product.
export class ProductFolderNotFound extends ApplicationException {
  private constructor(public readonly folderId: string) {
    super(`No product folder has the id ${folderId}`);
  }

  static withId(folderId: string): ProductFolderNotFound {
    return new ProductFolderNotFound(folderId);
  }
}
