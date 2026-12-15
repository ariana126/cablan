import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { DeleteProductFamilyCommand } from './delete-product-family.command';

/** Deletes a family without products. */
@CommandHandler(DeleteProductFamilyCommand)
export class DeleteProductFamilyHandler implements ICommandHandler<DeleteProductFamilyCommand> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly classifications: ProductClassifications,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: DeleteProductFamilyCommand): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const family = await this.classifications.familyWithId(command.familyId);
      await this.recordDependencies.assertNoDependents({
        type: 'ProductFamily',
        id: family.id.asString(),
      });
      family.delete(await this.classifications.names());
      await this.families.delete(family);
    });
  }
}
