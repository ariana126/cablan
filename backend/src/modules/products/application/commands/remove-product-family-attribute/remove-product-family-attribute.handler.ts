import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { RemoveProductFamilyAttributeCommand } from './remove-product-family-attribute.command';

/** Takes an attribute out of a family without products. */
@CommandHandler(RemoveProductFamilyAttributeCommand)
export class RemoveProductFamilyAttributeHandler implements ICommandHandler<RemoveProductFamilyAttributeCommand> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly classifications: ProductClassifications,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RemoveProductFamilyAttributeCommand): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const { familyId, attributeId } = command;
      const family = await this.classifications.familyWithId(familyId);
      this.classifications.assertHasAttribute(family, attributeId);
      await this.recordDependencies.assertNoDependents({
        type: 'ProductFamily',
        id: familyId.asString(),
      });
      family.removeAttribute(
        attributeId.asString(),
        await this.classifications.names(),
      );
      await this.families.save(family);
    });
  }
}
