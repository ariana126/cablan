import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { RemoveProductAttributeValueCommand } from './remove-product-attribute-value.command';

/** Removes a value no product has, from every family allowing it too. */
@CommandHandler(RemoveProductAttributeValueCommand)
export class RemoveProductAttributeValueHandler implements ICommandHandler<RemoveProductAttributeValueCommand> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly families: ProductFamilyRepository,
    private readonly classifications: ProductClassifications,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RemoveProductAttributeValueCommand): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const { attributeId, valueId } = command;
      const attribute = await this.classifications.attributeWithId(attributeId);
      attribute.valueWithId(valueId);
      await this.recordDependencies.assertNoDependents({
        type: 'ProductAttributeValue',
        id: valueId.asString(),
      });
      // The families first: their lists refer to the value.
      for (const family of await this.classifications.familiesWith(
        attributeId,
      )) {
        family.forgetValue(valueId.asString());
        await this.families.save(family);
      }
      attribute.removeValue(valueId);
      await this.attributes.save(attribute);
    });
  }
}
