import { UnitOfWork } from '@framework/application';
import { Identity } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import { AddProductAttributeValueCommand } from './add-product-attribute-value.command';

/** Adds a value to an attribute. Each family then allows it where it wants. */
@CommandHandler(AddProductAttributeValueCommand)
export class AddProductAttributeValueHandler implements ICommandHandler<
  AddProductAttributeValueCommand,
  string
> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly classifications: ProductClassifications,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: AddProductAttributeValueCommand): Promise<string> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const attribute = await this.classifications.attributeWithId(
        command.attributeId,
      );
      const valueId = Identity.new();
      attribute.addValue(valueId, command.name);
      await this.attributes.save(attribute);
      return valueId.asString();
    });
  }
}
