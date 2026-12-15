import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';

import { DeleteProductCommand } from './delete-product.command';

/** Deletes a product nothing references, and the folders it leaves empty. */
@CommandHandler(DeleteProductCommand)
export class DeleteProductHandler implements ICommandHandler<DeleteProductCommand> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly tree: ProductTree,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DeleteProductCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Exclusive, before reading: nobody is placed in a folder it removes.
      await this.lock.lockStructureExclusive();
      // Before asking what references it: an MI registered meanwhile either
      // commits first (and refuses the delete) or waits.
      await this.productRepository.lockForEdit([command.productId]);
      const product = await this.productRepository.get(command.productId);
      // A record another record references can be neither edited nor
      // deleted (issue #94) — checked before anything changes.
      await this.recordDependencies.assertNoDependents({
        type: 'Product',
        id: product.id.asString(),
      });
      product.delete();
      await this.productRepository.delete(product);
      await this.tree.pruneFrom(product.folderId());
    });
  }
}
