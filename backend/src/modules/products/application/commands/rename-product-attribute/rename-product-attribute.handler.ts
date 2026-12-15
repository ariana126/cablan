import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import { RenameProductAttributeCommand } from './rename-product-attribute.command';

/** Renames an attribute. No product is named by it, so none changes. */
@CommandHandler(RenameProductAttributeCommand)
export class RenameProductAttributeHandler implements ICommandHandler<RenameProductAttributeCommand> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly classifications: ProductClassifications,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RenameProductAttributeCommand): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const { attributeId, name } = command;
      const attribute = await this.classifications.attributeWithId(attributeId);
      await this.classifications.assertAttributeNameFree(name, attributeId);
      attribute.rename(name);
      await this.attributes.save(attribute);
    });
  }
}
