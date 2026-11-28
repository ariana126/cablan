import {
  ApplicationException,
  CompositionChange,
  RecordDependencies,
  UnitOfWork,
} from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductCompositionFactory } from '@products/application/service/product-composition.factory';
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
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditProductCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const product = await this.productRepository.get(command.productId);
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
      const changesOnlyName =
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
          changesOnlyCorrectableFields: changesOnlyName,
          before: { name: product.name().asString() },
          after: {
            name: (command.name ?? product.name()).asString(),
          },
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
          if (correction !== null && correctionGranted && revised) {
            // One event for the edit, the name included (issue #136).
            product.correctComposition(command.name ?? product.name(), revised);
          } else {
            if (command.name !== undefined) {
              product.rename(command.name);
            }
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
