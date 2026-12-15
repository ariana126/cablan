import {
  groupedByKind,
  RecordHasDependents,
  UnitOfWork,
} from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';
import { ProductFamilyDefinition } from '@products/domain/value/product-family-definition.vo';

import { SetAllowedValuesCommand } from './set-allowed-values.command';

/**
 * Replaces the values a family allows for an attribute, in one branch or in
 * all. A value a product has there can't be dropped (issue #94); what is shown
 * in names changing is a change of the products named by it.
 */
@CommandHandler(SetAllowedValuesCommand)
export class SetAllowedValuesHandler implements ICommandHandler<SetAllowedValuesCommand> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly products: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly structure: ProductStructureChanges,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: SetAllowedValuesCommand): Promise<void> {
    const { familyId, values, editorRole, confirmed } = command;
    const attributeId = command.attributeId.asString();
    const branch = command.branch?.map((id) => id.asString()) ?? null;
    await this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const family = await this.classifications.familyWithId(familyId);
      this.classifications.assertHasAttribute(family, command.attributeId);
      const names = await this.classifications.names();
      const before = family.definition();
      const after = before.withAllowedValues(
        attributeId,
        branch,
        values,
        names,
      );
      const products = await this.products.inFamilies([familyId]);
      SetAllowedValuesHandler.assertStillAllowed(after, products);
      await this.structure.carryOut(
        {
          record: { type: 'ProductFamily', id: familyId.asString() },
          families: [{ before, after, names, products }],
          editorRole,
          confirmed,
        },
        async () => {
          family.allowValues(attributeId, branch, values, names);
          await this.families.save(family);
        },
      );
    });
  }

  /** Refuses dropping a value in use, naming the products having it there. */
  private static assertStillAllowed(
    after: ProductFamilyDefinition,
    products: readonly Product[],
  ): void {
    const dropped = products.flatMap((product) => {
      const classification = product.classification();
      const valueId = classification && after.firstNotAllowed(classification);
      return valueId ? [{ product, valueId }] : [];
    });
    if (dropped.length === 0) {
      return;
    }
    const [{ valueId }] = dropped;
    throw RecordHasDependents.of(
      { type: 'ProductAttributeValue', id: valueId },
      groupedByKind(
        dropped
          .filter((each) => each.valueId === valueId)
          .map(({ product }) => ({
            kind: 'product',
            name: product.fullName().asString(),
          })),
      ),
    );
  }
}
