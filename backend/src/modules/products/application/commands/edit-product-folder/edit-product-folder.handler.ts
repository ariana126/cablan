import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import {
  changedOnly,
  ProductTree,
} from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { EditProductFolderCommand } from './edit-product-folder.command';

/**
 * Renames and/or re-codes a folder of the product tree; every product below
 * it takes its new full name and code. A folder is in use while a product
 * below it is (`ProductFolderDependentsProbe`), and is then locked (issue
 * #94) — but for the System Admin's confirmed correction, which carries each
 * product's new full name and code into every snapshot of it, product by
 * product, through the `Product` correction propagators.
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
    await this.unitOfWork.run(async () => {
      // Exclusive, before reading anything: every product below takes a new
      // full name, which nobody may derive or write meanwhile.
      await this.lock.lockStructureExclusive();
      const folder = await this.tree.folderWithId(command.folderId);
      const parentId = folder.parentId();
      await this.lock.lockParents([parentId]);
      const name = command.name.asString();
      const newCode = command.code ?? folder.code();
      const code = newCode.asString();
      const parentLocation = await this.tree.locationIn(parentId);
      const relocations = await this.tree.relocationsBelow(
        folder.id,
        parentLocation.extendedWith({ id: folder.id.asString(), name, code }),
      );
      // Every product below, before anything asks whether one is in use: a
      // MI registered meanwhile either commits first or waits.
      await this.products.lockForEdit(
        relocations.map(({ product }) => product.id),
      );
      const previously = relocations.map(({ product }) => ({
        name: product.fullName(),
        code: product.fullCode() ?? undefined,
      }));

      // A folder's name and code are all an edit of it changes, and both
      // are correctable.
      await this.recordDependencies.editRecordInUse(
        { type: 'ProductFolder', id: folder.id.asString() },
        {
          applyToRelatedRecords: command.applyToRelatedRecords,
          changesOnlyCorrectableFields: true,
          before: {
            name: folder.name().asString(),
            code: folder.code().asString(),
          },
          after: { name, code },
        },
        async () => {
          await this.tree.assertFree(parentId, {
            id: folder.id.asString(),
            name,
            code: command.code?.asString(),
          });
          await this.tree.assertFullNamesFree(relocations);
          folder.edit(command.name, newCode);
          await this.folders.save(folder);
          for (const { product, location } of changedOnly(relocations)) {
            product.followLocation(location, folder.id);
            await this.products.save(product);
          }
        },
      );

      // No snapshot holds a folder; the products below are what other
      // modules copied. Each goes through the framework's one entry point as
      // the granted correction of its full name and code, its write already
      // done above — so each propagator carries them.
      if (!command.applyToRelatedRecords.isGranted()) {
        return;
      }
      for (const [index, relocation] of relocations.entries()) {
        await this.recordDependencies.editRecordInUse(
          { type: 'Product', id: relocation.product.id.asString() },
          {
            applyToRelatedRecords: command.applyToRelatedRecords,
            changesOnlyCorrectableFields: true,
            before: previously[index],
            after: { name: relocation.fullName, code: relocation.fullCode },
          },
          () => Promise.resolve(),
        );
      }
    });
  }
}
