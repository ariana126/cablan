import { RecordHasDependents, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { DeleteProductFolderCommand } from './delete-product-folder.command';

/**
 * Deletes a folder of the product tree with every folder below it, all or
 * nothing — refused while any product at all sits below it, in use or not
 * (409 `record-has-dependents`, kind `product`). Stricter than the edit's
 * lock, and so checked here rather than by the folder's probe, which cannot
 * tell an edit from a delete. Deleting never cascades to a product.
 */
@CommandHandler(DeleteProductFolderCommand)
export class DeleteProductFolderHandler implements ICommandHandler<DeleteProductFolderCommand> {
  constructor(
    private readonly folders: ProductFolderRepository,
    private readonly products: ProductRepository,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DeleteProductFolderCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Exclusive, before reading anything: no folder or product can be
      // added to the subtree while it is read and deleted.
      await this.lock.lockStructureExclusive();
      const folder = await this.tree.folderWithId(command.folderId);
      const subtree = await this.folders.subtreeOf(folder.id);
      await this.lock.lockParents([
        folder.parentId(),
        ...subtree.map((each) => each.id),
      ]);
      const products = await this.products.inFolders(
        subtree.map((each) => each.id),
      );
      if (products.length > 0) {
        throw RecordHasDependents.of(
          { type: 'ProductFolder', id: folder.id.asString() },
          [
            {
              kind: 'product',
              count: products.length,
              names: products
                .map((product) => product.fullName())
                .toSorted((a, b) => a.localeCompare(b, 'fa')),
            },
          ],
        );
      }
      // Each folder's parent's path, read while the whole subtree is there.
      const locations: TreePath[] = [];
      for (const each of subtree) {
        locations.push(await this.tree.locationIn(each.parentId()));
      }
      // Deepest first, so no folder is deleted before the folders under it.
      for (const [index, each] of subtree.entries()) {
        each.delete(locations[index]);
        await this.folders.delete(each);
      }
    });
  }
}
