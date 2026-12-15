import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';
import { FamilyChange } from '@products/domain/service/product-structure-plan';

import { RenameProductAttributeValueCommand } from './rename-product-attribute-value.command';

/** Renames a value everywhere: in every family, folder and automatic name. */
@CommandHandler(RenameProductAttributeValueCommand)
export class RenameProductAttributeValueHandler implements ICommandHandler<RenameProductAttributeValueCommand> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly products: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly structure: ProductStructureChanges,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RenameProductAttributeValueCommand): Promise<void> {
    const { attributeId, valueId, name, editorRole, confirmed } = command;
    await this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const attribute = await this.classifications.attributeWithId(attributeId);
      attribute.valueWithId(valueId);
      const currentNames = await this.classifications.names();
      const names = currentNames.withValueNamed(
        valueId.asString(),
        name.asString(),
      );
      const families: FamilyChange[] = [];
      for (const family of await this.classifications.familiesWith(
        attributeId,
      )) {
        families.push({
          before: family.definition(),
          after: family.definition(),
          names,
          products: await this.products.inFamilies([family.id]),
        });
      }
      await this.structure.carryOut(
        {
          record: { type: 'ProductAttributeValue', id: valueId.asString() },
          families,
          editorRole,
          confirmed,
          assertOwnNameFree: () => attribute.assertValueNameFree(name, valueId),
        },
        async () => {
          attribute.renameValue(valueId, name);
          await this.attributes.save(attribute);
        },
      );
    });
  }
}
