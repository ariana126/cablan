import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductStructureChanges } from '@products/application/service/product-structure-changes';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { ClassificationInputInvalid } from '@products/domain/exceptions/classification-input-invalid.exception';
import { ProductAttributeValueNotAllowed } from '@products/domain/exceptions/product-attribute-value-not-allowed.exception';
import { ProductFamilyAttributeValuesMissing } from '@products/domain/exceptions/product-family-attribute-values-missing.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';
import { ClassificationNames } from '@products/domain/value/classification-names';

import { AddProductFamilyAttributeCommand } from './add-product-family-attribute.command';

/**
 * Adds an attribute to a family, with a value for every product it has: a
 * product has one for each attribute of its family, always.
 */
@CommandHandler(AddProductFamilyAttributeCommand)
export class AddProductFamilyAttributeHandler implements ICommandHandler<AddProductFamilyAttributeCommand> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly products: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly structure: ProductStructureChanges,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: AddProductFamilyAttributeCommand): Promise<void> {
    const { familyId, values, editorRole, confirmed } = command;
    const attributeId = command.attributeId.asString();
    await this.unitOfWork.run(async () => {
      await this.lock.lockStructureExclusive();
      const family = await this.classifications.familyWithId(familyId);
      await this.classifications.attributeWithId(command.attributeId);
      const names = await this.classifications.names();
      const before = family.definition();
      const position = command.position ?? before.treeOrder().length;
      const after = before.withAttribute(attributeId, position, values, names);
      const products = await this.products.inFamilies([familyId]);
      const valueByProduct = AddProductFamilyAttributeHandler.valuesOf(
        command,
        products,
        names,
      );
      await this.structure.carryOut(
        {
          record: { type: 'ProductFamily', id: familyId.asString() },
          families: [
            {
              before,
              after,
              names,
              products,
              added: { attributeId, valueByProduct },
            },
          ],
          editorRole,
          confirmed,
        },
        async () => {
          family.addAttribute(attributeId, position, values, names);
          await this.families.save(family);
        },
      );
    });
  }

  /** The value of each product, refused when one lacks an allowed one. */
  private static valuesOf(
    { attributeId, values, productValues }: AddProductFamilyAttributeCommand,
    products: readonly Product[],
    names: ClassificationNames,
  ): Map<string, string> {
    const given = new Map(
      productValues.map(({ productId, valueId }) => [
        productId.asString(),
        valueId.asString(),
      ]),
    );
    const ids = new Set(products.map(({ id }) => id.asString()));
    if (
      given.size !== productValues.length ||
      [...given.keys()].some((id) => !ids.has(id))
    ) {
      throw ClassificationInputInvalid.on(
        'productValues',
        'Each must be another product of the family',
      );
    }
    const attributeName = names.attribute(attributeId.asString());
    const without = products.filter(({ id }) => !given.has(id.asString()));
    if (without.length > 0) {
      throw ProductFamilyAttributeValuesMissing.of(
        attributeName,
        without.map((product) => product.fullName().asString()),
      );
    }
    const notAllowed = [...given.values()].find(
      (valueId) => !values.some((value) => value.valueId === valueId),
    );
    if (notAllowed !== undefined) {
      throw ProductAttributeValueNotAllowed.of(
        attributeName,
        names.value(notAllowed),
      );
    }
    return given;
  }
}
