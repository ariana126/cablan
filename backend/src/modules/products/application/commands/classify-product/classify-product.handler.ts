import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductAlreadyClassified } from '@products/application/exceptions';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';

import { ClassifyProductCommand } from './classify-product.command';

/**
 * Gives a product without a family one, in place: it is named, coded and put
 * in the tree as a product registered with those values would be, and keeps
 * its id, so whatever references it stays.
 */
@CommandHandler(ClassifyProductCommand)
export class ClassifyProductHandler implements ICommandHandler<
  ClassifyProductCommand,
  ProductReadModel
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly folders: ProductFolderRepository,
    private readonly classifications: ProductClassifications,
    private readonly tree: ProductTree,
    private readonly readModels: ProductReadModels,
    private readonly lock: ProductTreeLock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: ClassifyProductCommand): Promise<ProductReadModel> {
    return this.unitOfWork.run(async () => {
      // Exclusive, before reading: it may make folders.
      await this.lock.lockStructureExclusive();
      // Before anything asks what references it: an MI taking its snapshot
      // meanwhile either commits first or waits for this.
      await this.products.lockForEdit([command.productId]);
      const product = await this.products.get(command.productId);
      if (product.classification() !== null) {
        throw ProductAlreadyClassified.of(product.id.asString());
      }
      const { classification, fullName, folderNames } =
        await this.classifications.classifiedProduct(
          command.familyId,
          command.values,
          command.naming,
          command.name,
        );
      const { location, code, missingFolders } =
        await this.tree.placeFor(folderNames);
      // What an MI copies of it is its full name and full code, so for a
      // product in use this is the System Admin's correction of the two.
      await this.recordDependencies.editRecordInUse(
        { type: 'Product', id: product.id.asString() },
        {
          applyToRelatedRecords: command.applyToRelatedRecords,
          changesOnlyCorrectableFields: true,
          before: {
            name: product.fullName().asString(),
            code: product.fullCode() ?? undefined,
          },
          after: {
            name: fullName.asString(),
            code: location.fullCodeOf(code.asString()),
          },
        },
        async () => {
          await this.tree.assertFullNameFree(fullName.asString(), product.id);
          for (const folder of missingFolders) {
            await this.folders.save(folder);
          }
          product.classify(classification, fullName, code, location);
          await this.products.save(product);
        },
      );

      return this.readModels.of(product);
    });
  }
}
