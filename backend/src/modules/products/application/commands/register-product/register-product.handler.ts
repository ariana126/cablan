import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';

import { RegisterProductCommand } from './register-product.command';

@CommandHandler(RegisterProductCommand)
export class RegisterProductHandler implements ICommandHandler<
  RegisterProductCommand,
  ProductReadModel
> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RegisterProductCommand): Promise<ProductReadModel> {
    return this.unitOfWork.run(async () => {
      await this.lock.lockStructureShared();
      const location = await this.tree.locationIn(command.folderId);
      // An empty full name (issue #141) is the request's own 400 too.
      const fullName = command.naming.fullNameOf(location, command.name);
      await this.lock.lockParents([command.folderId]);
      // Sibling name, then sibling code, then the full name — the order of
      // every write in the product tree.
      await this.tree.assertFree(command.folderId, {
        name: ProductTree.siblingNameOf(command.name),
        code: command.code.asString(),
      });
      await this.tree.assertFullNameFree(fullName);
      const product = Product.register(
        command.name,
        command.code,
        location,
        command.naming,
      );
      await this.productRepository.save(product);

      return ProductReadModel.fromDomain(product);
    });
  }
}
