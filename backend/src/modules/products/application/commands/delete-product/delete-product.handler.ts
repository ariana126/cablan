import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';

import { DeleteProductCommand } from './delete-product.command';

@CommandHandler(DeleteProductCommand)
export class DeleteProductHandler implements ICommandHandler<DeleteProductCommand> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly recordDependencies: RecordDependencies,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DeleteProductCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Shared, before reading: a folder edit loading this product to give
      // it a new full name would otherwise save it back after the delete.
      await this.lock.lockStructureShared();
      // Before asking what references it: a standard BOM registered
      // meanwhile either commits first (and refuses the delete) or waits.
      await this.productRepository.lockForEdit([command.productId]);
      const product = await this.productRepository.get(command.productId);
      // A record another record references can be neither edited nor
      // deleted (issue #94) — checked before anything changes.
      await this.recordDependencies.assertNoDependents({
        type: 'Product',
        id: product.id.asString(),
      });
      product.delete();
      // Hard delete: nothing references the product any more, so the row is
      // removed outright (its own composition rows with it) rather than
      // upserted behind a flag. No material or component is deleted with it.
      await this.productRepository.delete(product);
    });
  }
}
