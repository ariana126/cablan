import { RecordDependencies, UnitOfWork } from '@framework/application';
import { Identity, Role } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductMoveNotPermitted } from '@products/application/exceptions';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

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
      // Issue #141: its naming is part of its name — a change of it changes
      // its full name, and is edited (and corrected) as the name is. An
      // empty full name is the request's own 400, before anything else.
      const naming = command.naming ?? product.naming();
      const fullName = naming.fullNameOf(location, name);
      const code = await this.codeOf(product, command, folderId, name);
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
          // Sibling name, then sibling code — unless it keeps the one it
          // has — then the full name.
          await this.tree.assertFree(folderId, {
            id: product.id.asString(),
            name: ProductTree.siblingNameOf(name),
            code: command.code === undefined ? undefined : code.asString(),
          });
          await this.tree.assertFullNameFree(fullName, [product.id]);
          product.relocate(name, code, location, naming);
          await this.productRepository.save(product);
        },
      );
    });
  }

  /**
   * The code the edit leaves it with (issue #148): given by the folder it
   * moves to, whatever the command asks for; else the one asked for; else its
   * own — or, not yet carried over and so without one, given by the folder it
   * sits in. A code given is the smallest free one there, its name checked
   * first; a folder with none left refuses it.
   */
  private async codeOf(
    product: Product,
    command: EditProductCommand,
    folderId: Identity | null,
    name: ProductName,
  ): Promise<TreeNodeCode> {
    const kept = product.wouldMoveTo(folderId)
      ? null
      : (command.code ?? product.code());
    return (
      kept ??
      this.tree.codeFor(folderId, {
        id: product.id.asString(),
        name: ProductTree.siblingNameOf(name),
      })
    );
  }
}
