import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import { DeleteProductAttributeCommand } from './delete-product-attribute.command';

/** Deletes an attribute, with its values, unless a family uses it. */
@CommandHandler(DeleteProductAttributeCommand)
export class DeleteProductAttributeHandler implements ICommandHandler<DeleteProductAttributeCommand> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly classifications: ProductClassifications,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: DeleteProductAttributeCommand): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const attribute = await this.classifications.attributeWithId(
        command.attributeId,
      );
      await this.recordDependencies.assertNoDependents({
        type: 'ProductAttribute',
        id: attribute.id.asString(),
      });
      attribute.delete();
      await this.attributes.delete(attribute);
    });
  }
}
