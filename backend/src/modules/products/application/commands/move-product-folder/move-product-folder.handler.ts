import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import {
  changedOnly,
  ProductTree,
} from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { MoveProductFolderCommand } from './move-product-folder.command';

/**
 * Moves a folder of the product tree, with everything below it, into another
 * folder or to the root, which gives it its code there (issue #148); every
 * product below takes its new full name and code. A folder in use — a product below it in use — is never moved, by
 * anyone: there is no System Admin exception for it.
 */
@CommandHandler(MoveProductFolderCommand)
export class MoveProductFolderHandler implements ICommandHandler<MoveProductFolderCommand> {
  constructor(
    private readonly folders: ProductFolderRepository,
    private readonly products: ProductRepository,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: MoveProductFolderCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Exclusive, before reading anything: no other folder write can change
      // the paths read next — two moves could otherwise make a cycle
      // together — and no product below is written meanwhile.
      await this.lock.lockStructureExclusive();
      const folder = await this.tree.folderWithId(command.folderId);
      const { origin, destination } = await this.tree.movePaths(
        folder,
        command.parentId,
      );
      await this.lock.lockParents([folder.parentId(), command.parentId]);
      // Every product below, before asking whether one is in use: a standard
      // BOM registered meanwhile either commits first or waits.
      const below = await this.tree.productsBelow(folder.id);
      await this.products.lockForEdit(below.map(({ id }) => id));
      await this.recordDependencies.assertNoDependents({
        type: 'ProductFolder',
        id: folder.id.asString(),
      });
      folder.assertCanMoveTo(destination);
      if (!folder.wouldMoveTo(command.parentId)) {
        return;
      }
      const code = await this.tree.codeFor(command.parentId, {
        id: folder.id.asString(),
        name: folder.name().asString(),
      });
      const relocations = await this.tree.relocationsBelow(
        folder.id,
        destination.extendedWith({
          ...folder.asSegment(),
          code: code.asString(),
        }),
      );
      await this.tree.assertFullNamesFree(relocations);

      folder.moveTo(destination, origin, code);
      await this.folders.save(folder);
      for (const { product, location } of changedOnly(relocations)) {
        product.followLocation(location, folder.id);
        await this.products.save(product);
      }
    });
  }
}
