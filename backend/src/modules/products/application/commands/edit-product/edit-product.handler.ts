import { RecordDependencies, UnitOfWork } from '@framework/application';
import { Role } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductMoveNotPermitted } from '@products/application/exceptions';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ProductRepository } from '@products/domain/service/product.repository';

import { EditProductCommand } from './edit-product.command';

@CommandHandler(EditProductCommand)
export class EditProductHandler implements ICommandHandler<EditProductCommand> {
  constructor(
    private readonly productRepository: ProductRepository,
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
      // Issue #137: a folder other than its own is a move, the System
      // Admin's alone — refused before anything is checked against the tree
      // or against what references it.
      if (
        product.wouldMoveTo(command.folderId) &&
        command.editorRole !== Role.SystemAdmin
      ) {
        throw ProductMoveNotPermitted.of(product.id.asString());
      }
      // Where the edit leaves it in the product tree: its folder, unless it
      // is moved — locking the children of the folder it leaves and of the
      // one it goes to, whose namespaces it is checked against.
      const folderId =
        command.folderId === undefined ? product.folderId() : command.folderId;
      const location = await this.tree.locationIn(folderId);
      await this.lock.lockParents([product.folderId(), folderId]);
      const name = command.name ?? product.name();
      const code = command.code ?? product.code();
      if (code === null) {
        // Only a product not yet carried over has none; the route always
        // sends one.
        throw new Error(
          `Product ${product.id.asString()} needs a code to be edited`,
        );
      }
      // Issue #141: its naming is part of its name — a change of it changes
      // its full name, and is edited (and corrected) as the name is. An
      // empty full name is the request's own 400, before anything else.
      const naming = command.naming ?? product.naming();
      const fullName = naming.fullNameOf(location, name);
      const fullCode = location.fullCodeOf(code.asString());
      // A record another record references — an MI (ADR 0011) — can be
      // neither edited nor deleted (issue #94), unless it is the System
      // Admin's correction of its name, code, folder or naming (issues #110,
      // #141), carried into the snapshots of its full name and code. Its
      // recipe is its MIs', so everything an edit can send is correctable.
      await this.recordDependencies.editRecordInUse(
        { type: 'Product', id: product.id.asString() },
        {
          applyToRelatedRecords: command.applyToRelatedRecords,
          changesOnlyCorrectableFields: true,
          // Other modules snapshot the product's full name and code.
          before: {
            name: product.fullName(),
            code: product.fullCode() ?? undefined,
          },
          after: { name: fullName, code: fullCode },
        },
        async () => {
          // Sibling name, then sibling code, then the full name.
          await this.tree.assertFree(folderId, {
            id: product.id.asString(),
            name: ProductTree.siblingNameOf(name),
            code: code.asString(),
          });
          await this.tree.assertFullNameFree(fullName, [product.id]);
          product.relocate(name, code, location, naming);
          await this.productRepository.save(product);
        },
      );
    });
  }
}
