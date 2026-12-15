import { ApplicationException } from '@framework/application';

// No folder of the product tree has this id. A 404 `product-folder-not-found`
// carrying `folderId`, rather than the generic `entity-not-found`.
export class ProductFolderNotFound extends ApplicationException {
  private constructor(public readonly folderId: string) {
    super(`No product folder has the id ${folderId}`);
  }

  static withId(folderId: string): ProductFolderNotFound {
    return new ProductFolderNotFound(folderId);
  }
}
