import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ClassificationInputInvalid } from '@products/domain/exceptions/classification-input-invalid.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFullName } from '@products/domain/value/product-full-name.vo';

import { EditProductCommand } from './edit-product.command';

/** Changes a product's name, how it is named and/or its code — nothing else of it. */
@CommandHandler(EditProductCommand)
export class EditProductHandler implements ICommandHandler<EditProductCommand> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditProductCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Before reading anything: no folder above it is rewritten meanwhile.
      await this.lock.lockStructureShared();
      // Before anything asks what references it: an MI taking its snapshot
      // meanwhile either commits first or waits for this edit.
      await this.productRepository.lockForEdit([command.productId]);
      const product = await this.productRepository.get(command.productId);
      const folderId = product.folderId();
      await this.lock.lockParents([folderId]);
      const location = await this.tree.locationIn(folderId);
      const fullName = await this.fullNameOf(product, command);
      const code =
        command.changes.code ??
        product.code() ??
        (await this.tree.codeIn(folderId));
      // A product an MI references can't be edited (issue #94), unless it is
      // the System Admin's correction (issue #110), carried into the
      // snapshots of its full name and code — all an edit can change.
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
          if (command.changes.code !== undefined) {
            await this.tree.assertCodeFree(folderId, product.id, code);
          }
          await this.tree.assertFullNameFree(fullName.asString(), product.id);
          product.edit(fullName, code, location);
          await this.productRepository.save(product);
        },
      );
    });
  }

  /** The full name the edit leaves it with; a manual one not given stays. */
  private async fullNameOf(
    product: Product,
    { changes }: EditProductCommand,
  ): Promise<ProductFullName> {
    const current = product.fullName();
    const naming = changes.naming ?? current.naming();
    if (
      naming === 'manual' &&
      !current.isAutomatic() &&
      changes.name === undefined
    ) {
      return current;
    }
    const classification = product.classification();
    if (naming === 'automatic' && classification === null) {
      throw ClassificationInputInvalid.on(
        'naming',
        'A product without a family is named by hand',
      );
    }
    const family =
      classification &&
      (await this.classifications.familyWithId(classification.familyId()));
    const names = await this.classifications.names();
    return ProductFullName.chosen(naming, changes.name, () =>
      family && classification
        ? family.definition().automaticNameOf(classification, names)
        : '',
    );
  }
}
