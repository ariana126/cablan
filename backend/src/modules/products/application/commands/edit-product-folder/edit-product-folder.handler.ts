import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { EditProductFolderCommand } from './edit-product-folder.command';

/**
 * Gives a folder another code; every product below takes its new full code.
 * A folder is in use while a product below it is
 * (`ProductFolderDependentsProbe`), and is then locked (issue #94) — but for
 * the System Admin's confirmed correction, carried into every snapshot of
 * each product below.
 */
@CommandHandler(EditProductFolderCommand)
export class EditProductFolderHandler implements ICommandHandler<EditProductFolderCommand> {
  constructor(
    private readonly folders: ProductFolderRepository,
    private readonly products: ProductRepository,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditProductFolderCommand): Promise<void> {
    const { folderId, code, applyToRelatedRecords } = command;
    await this.unitOfWork.run(async () => {
      // Exclusive, before reading: every product below takes a new full code.
      await this.lock.lockStructureExclusive();
      const folder = await this.tree.folderWithId(folderId);
      const below = await this.tree.productsBelow(folderId);
      // Before anything asks whether one is in use: an MI registered
      // meanwhile either commits first or waits.
      await this.products.lockForEdit(below.map((product) => product.id));
      const name = folder.name().asString();
      await this.recordDependencies.editRecordInUse(
        { type: 'ProductFolder', id: folderId.asString() },
        {
          applyToRelatedRecords,
          changesOnlyCorrectableFields: true,
          before: { name, code: folder.code().asString() },
          after: { name, code: code.asString() },
        },
        async () => {
          await this.tree.assertCodeFree(folder.parentId(), folderId, code);
          if (code.equals(folder.code())) {
            return;
          }
          folder.recode(code);
          await this.folders.save(folder);
        },
      );
      // No snapshot holds a folder; the products below are what other modules
      // copied, so each is corrected as itself.
      for (const product of below) {
        const fullName = product.fullName().asString();
        const previousCode = product.fullCode() ?? undefined;
        const location = await this.tree.locationIn(product.folderId());
        const fullCode = location.fullCodeOf(product.code()?.asString() ?? '');
        if (fullCode === previousCode) {
          continue;
        }
        await this.recordDependencies.editRecordInUse(
          { type: 'Product', id: product.id.asString() },
          {
            applyToRelatedRecords,
            changesOnlyCorrectableFields: true,
            before: { name: fullName, code: previousCode },
            after: { name: fullName, code: fullCode },
          },
          async () => {
            product.follow(location, fullName);
            await this.products.save(product);
          },
        );
      }
    });
  }
}
