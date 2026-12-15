import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { RegisterProductFamilyCommand } from './register-product-family.command';

/** Defines a family on attributes there are, allowing no value yet. */
@CommandHandler(RegisterProductFamilyCommand)
export class RegisterProductFamilyHandler implements ICommandHandler<
  RegisterProductFamilyCommand,
  string
> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly classifications: ProductClassifications,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RegisterProductFamilyCommand): Promise<string> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      for (const attributeId of command.attributeIds) {
        await this.classifications.attributeWithId(attributeId);
      }
      await this.classifications.assertFamilyNameFree(command.name);
      const family = ProductFamily.register(
        command.name,
        command.attributeIds.map((id) => id.asString()),
        command.nameOrder?.map((id) => id.asString()),
        await this.classifications.names(),
      );
      await this.families.save(family);
      return family.id.asString();
    });
  }
}
