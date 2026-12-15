import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import { RegisterProductAttributeCommand } from './register-product-attribute.command';

/** Defines an attribute, without values yet. */
@CommandHandler(RegisterProductAttributeCommand)
export class RegisterProductAttributeHandler implements ICommandHandler<
  RegisterProductAttributeCommand,
  string
> {
  constructor(
    private readonly attributes: ProductAttributeRepository,
    private readonly classifications: ProductClassifications,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RegisterProductAttributeCommand): Promise<string> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      await this.classifications.assertAttributeNameFree(command.name);
      const attribute = ProductAttribute.register(command.name);
      await this.attributes.save(attribute);
      return attribute.id.asString();
    });
  }
}
