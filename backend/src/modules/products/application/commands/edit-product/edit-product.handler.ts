import {
  ApplicationException,
  CompositionChange,
  RecordDependencies,
  UnitOfWork,
} from '@framework/application';
import { Role } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductMoveNotPermitted } from '@products/application/exceptions';
import { ProductCompositionFactory } from '@products/application/service/product-composition.factory';
import { ProductTree } from '@products/application/service/product-tree';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductCompositionCorrection } from '@products/domain/value/product-composition-correction';
import { RevisedComponentLine } from '@products/domain/value/revised-component-line.vo';

import { assertCompositionInvariants } from '../assert-composition-invariants';
import { EditProductComponentInput } from '../product-component.input';
import { EditProductCommand } from './edit-product.command';

@CommandHandler(EditProductCommand)
export class EditProductHandler implements ICommandHandler<EditProductCommand> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly compositionFactory: ProductCompositionFactory,
    private readonly tree: ProductTree,
    private readonly lock: ProductTreeLock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditProductCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      // Before reading anything: no folder above it is rewritten meanwhile.
      await this.lock.lockStructureShared();
      // Before anything asks what references it: a standard BOM taking its
      // snapshot meanwhile either commits first or waits for this edit.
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
      const correctionGranted = command.applyToRelatedRecords.isGranted();
      // Whether the composition is left as it is, only reordered, or
      // corrected can only be told once the request's composition is
      // resolved. The System Admin's confirmed edit resolves it strictly
      // (issue #136): its 400s — an unknown `replacesId`, an unregistered
      // name — come before any 409.
      let revised: RevisedComponentLine[] | undefined;
      if (command.components !== undefined) {
        revised = correctionGranted
          ? await this.revisedComponentLinesOf(command, product)
          : await this.resolvableComponentLinesOf(command, product);
      }
      const componentLines = revised?.map((line) => line.line());
      // The new order of component ids when the composition is only
      // reordered (issue #122).
      const reorderedComposition =
        componentLines !== undefined &&
        product.reordersComponents(componentLines)
          ? componentLines.map((line) => line.componentId().asString())
          : undefined;
      // What the composition change corrects, when it adds or replaces and
      // removes nothing (issue #136).
      const correction =
        revised === undefined ? null : product.compositionCorrectionBy(revised);
      // Its name, code and folder are correctable — they reach the snapshots
      // as its full name and code; its composition only as a reordering or
      // the corrections above.
      const changesOnlyCorrectableFields =
        command.components === undefined ||
        (componentLines !== undefined &&
          (reorderedComposition !== undefined ||
            correction !== null ||
            product.changesOnlyCorrectableFields(componentLines)));

      // A record another record references can be neither edited nor
      // deleted (issue #94) — unless it is the System Admin's correction of
      // its name (issue #110) or of its composition (issue #136), carried
      // into its standard and daily BOMs, or a reordering of its components
      // (issue #122), carried the same way, alone or riding along with a
      // correction of its name.
      await this.recordDependencies.editRecordInUse(
        { type: 'Product', id: product.id.asString() },
        {
          applyToRelatedRecords: command.applyToRelatedRecords,
          changesOnlyCorrectableFields,
          // Other modules snapshot the product's full name and code.
          before: {
            name: product.fullName(),
            code: product.fullCode() ?? undefined,
          },
          after: { name: fullName, code: fullCode },
          reorderedComposition,
          compositionChange:
            correction === null
              ? undefined
              : EditProductHandler.compositionChangeOf(
                  correction,
                  command.components ?? [],
                ),
        },
        async () => {
          // Sibling name, then sibling code, then the full name.
          await this.tree.assertFree(folderId, {
            id: product.id.asString(),
            name: ProductTree.siblingNameOf(name),
            code: code.asString(),
          });
          await this.tree.assertFullNameFree(fullName, [product.id]);
          if (correction !== null && correctionGranted && revised) {
            // One event for the edit, the name and naming included (issues
            // #136, #141); its code and folder after, as the edit leaves it.
            product.correctComposition(name, revised, location, code, naming);
          } else {
            product.relocate(name, code, location, naming);
            if (command.components !== undefined) {
              revised ??= await this.revisedComponentLinesOf(command, product);
              // An unchanged composition is left as it is.
              product.updateComponents(revised.map((line) => line.line()));
            }
          }
          await this.productRepository.save(product);
        },
      );
    });
  }

  /**
   * The request's composition resolved — or `undefined` when it cannot be,
   * so that the edit of a product in use is still refused (409) before its
   * composition's own 400; resolving it again inside the edit then throws.
   */
  private async resolvableComponentLinesOf(
    command: EditProductCommand,
    product: Product,
  ): Promise<RevisedComponentLine[] | undefined> {
    try {
      return await this.revisedComponentLinesOf(command, product);
    } catch (error) {
      if (error instanceof ApplicationException) {
        return undefined;
      }
      throw error;
    }
  }

  private revisedComponentLinesOf(
    command: EditProductCommand,
    product: Product,
  ): Promise<RevisedComponentLine[]> {
    const components = command.components ?? [];
    assertCompositionInvariants(components);
    return this.compositionFactory.reviseComponentLines(
      product.components(),
      components,
    );
  }

  /**
   * The correction as the snapshots' propagators take it: each added line
   * with the standard weights its request entry gave — the entry at the same
   * position, since the composition is resolved entry by entry, in order.
   */
  private static compositionChangeOf(
    correction: ProductCompositionCorrection,
    components: readonly EditProductComponentInput[],
  ): CompositionChange {
    return {
      ...correction,
      added: correction.added.map((line) => ({
        ...line,
        standardWeights:
          components[line.componentPosition]?.materials[line.materialPosition]
            ?.standardWeights ?? [],
      })),
    };
  }
}
