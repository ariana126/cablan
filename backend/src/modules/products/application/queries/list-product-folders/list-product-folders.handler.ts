import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { ListProductFoldersQuery } from './list-product-folders.query';
import { ProductFolderReadModel } from './product-folder.read-model';

/**
 * Every folder of the product tree, flat, ordered by full name. A folder's
 * full name and code are not stored; they are built here from the one list,
 * each folder's path walked in memory.
 */
@QueryHandler(ListProductFoldersQuery)
export class ListProductFoldersHandler implements IQueryHandler<
  ListProductFoldersQuery,
  ProductFolderReadModel[]
> {
  constructor(private readonly folders: ProductFolderRepository) {}

  async execute(): Promise<ProductFolderReadModel[]> {
    const folders = await this.folders.list();
    const byId = new Map(
      folders.map((folder) => [folder.id.asString(), folder]),
    );
    const paths = new Map<string, TreePath>();
    const pathTo = (folder: ProductFolder): TreePath => {
      const known = paths.get(folder.id.asString());
      if (known !== undefined) {
        return known;
      }
      const parentId = folder.parentId();
      const parent =
        parentId === null ? undefined : byId.get(parentId.asString());
      const path = (
        parent === undefined ? TreePath.root() : pathTo(parent)
      ).extendedWith(folder.asSegment());
      paths.set(folder.id.asString(), path);
      return path;
    };
    return folders
      .map((folder) => {
        const path = pathTo(folder);
        return new ProductFolderReadModel(
          folder.id.asString(),
          folder.parentId()?.asString() ?? null,
          folder.name().asString(),
          folder.code().asString(),
          path.fullName(),
          path.fullCode(),
        );
      })
      .toSorted((a, b) => a.fullName.localeCompare(b.fullName, 'fa'));
  }
}
