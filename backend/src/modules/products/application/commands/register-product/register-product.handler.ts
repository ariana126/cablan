import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { RegisterProductCommand } from './register-product.command';

/**
 * Registers a product of a family with a value for each of its attributes.
 * The system makes what is missing of its folders, gives each and the product
 * a code, and names it unless it is named by hand.
 */
@CommandHandler(RegisterProductCommand)
export class RegisterProductHandler implements ICommandHandler<
  RegisterProductCommand,
  ProductReadModel
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly folders: ProductFolderRepository,
    private readonly classifications: ProductClassifications,
    private readonly tree: ProductTree,
    private readonly readModels: ProductReadModels,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RegisterProductCommand): Promise<ProductReadModel> {
    return this.unitOfWork.run(async () => {
      // Exclusive, before reading: it may make folders.
      await this.lock.lockStructureExclusive();
      const { classification, fullName, folderNames } =
        await this.classifications.classifiedProduct(
          command.familyId,
          command.values,
          command.naming,
          command.name,
        );
      await this.tree.assertFullNameFree(fullName.asString());
      const { location, code, missingFolders } =
        await this.tree.placeFor(folderNames);
      for (const folder of missingFolders) {
        await this.folders.save(folder);
      }
      const product = Product.register(
        classification,
        fullName,
        code,
        location,
      );
      await this.products.save(product);

      return this.readModels.of(product);
    });
  }
}
