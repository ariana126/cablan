import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { EditProductFamilyCommand } from './edit-product-family.command';

/** Changes a family's name and/or the order of its attributes, in the tree or in names. */
@CommandHandler(EditProductFamilyCommand)
export class EditProductFamilyHandler implements ICommandHandler<EditProductFamilyCommand> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly products: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly structure: ProductStructureChanges,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditProductFamilyCommand): Promise<void> {
    const { familyId, changes, editorRole, confirmed } = command;
    const edit = {
      name: changes.name,
      treeOrder: changes.treeOrder?.map((id) => id.asString()),
      nameOrder: changes.nameOrder?.map((id) => id.asString()),
    };
    await this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const family = await this.classifications.familyWithId(familyId);
      const names = await this.classifications.names();
      const before = family.definition();
      const after = before.edited(edit, names);
      await this.structure.carryOut(
        {
          record: { type: 'ProductFamily', id: familyId.asString() },
          families: [
            {
              before,
              after,
              names,
              products: await this.products.inFamilies([familyId]),
            },
          ],
          editorRole,
          confirmed,
          assertOwnNameFree: () =>
            this.classifications.assertFamilyNameFree(after.name(), familyId),
        },
        async () => {
          family.edit(edit, names);
          await this.families.save(family);
        },
      );
    });
  }
}
