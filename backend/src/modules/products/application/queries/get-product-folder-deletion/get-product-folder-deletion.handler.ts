import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { GetProductFolderDeletionQuery } from './get-product-folder-deletion.query';
import { ProductFolderDeletionReadModel } from './product-folder-deletion.read-model';

/**
 * How many folders deleting this one would take with it — what the
 * confirmation states before the delete. Whether the delete is allowed (no
 * product below) is the delete's to say.
 */
@QueryHandler(GetProductFolderDeletionQuery)
export class GetProductFolderDeletionHandler implements IQueryHandler<
  GetProductFolderDeletionQuery,
  ProductFolderDeletionReadModel
> {
  constructor(private readonly folders: ProductFolderRepository) {}

  async execute(
    query: GetProductFolderDeletionQuery,
  ): Promise<ProductFolderDeletionReadModel> {
    const subtree = await this.folders.subtreeOf(query.folderId);
    if (subtree.length === 0) {
      throw ProductFolderNotFound.withId(query.folderId.asString());
    }
    return new ProductFolderDeletionReadModel(subtree.length);
  }
}
