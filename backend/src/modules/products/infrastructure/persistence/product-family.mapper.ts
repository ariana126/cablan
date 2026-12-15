import { Identity } from '@framework/domain';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { AllowedValues } from '@products/domain/value/allowed-values.vo';
import { ProductFamilyDefinition } from '@products/domain/value/product-family-definition.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

// What the domain owns of a family; timestamps stay the database's.
export interface ProductFamilyRecord {
  id: string;
  name: string;
  attributes: {
    attributeId: string;
    treePosition: number;
    namePosition: number;
  }[];
  /** In order, as are each one's values. */
  allowedLists: {
    attributeId: string;
    /** Empty for the attribute's default list. */
    branch: string[];
    values: { valueId: string; showInName: boolean }[];
  }[];
}

export const ProductFamilyMapper = {
  toDomain(record: ProductFamilyRecord): ProductFamily {
    const inOrderOf = (position: 'treePosition' | 'namePosition') =>
      record.attributes
        .toSorted((a, b) => a[position] - b[position])
        .map(({ attributeId }) => attributeId);
    return ProductFamily.fromPersistence(
      Identity.fromString(record.id),
      ProductFamilyDefinition.of(
        TreeNodeName.fromString(record.name),
        inOrderOf('namePosition'),
        AllowedValues.of(
          inOrderOf('treePosition'),
          record.allowedLists.map(({ attributeId, branch, values }) => ({
            attributeId,
            branch: branch.length === 0 ? null : branch,
            values,
          })),
        ),
      ),
    );
  },

  toPersistence(entity: ProductFamily): ProductFamilyRecord {
    const definition = entity.definition();
    const nameOrder = definition.nameOrder();
    return {
      id: entity.id.asString(),
      name: definition.name().asString(),
      attributes: definition.treeOrder().map((attributeId, treePosition) => ({
        attributeId,
        treePosition,
        namePosition: nameOrder.indexOf(attributeId),
      })),
      allowedLists: definition
        .allowedValues()
        .lists()
        .map(({ attributeId, branch, values }) => ({
          attributeId,
          branch: [...(branch ?? [])],
          values: values.map(({ valueId, showInName }) => ({
            valueId,
            showInName,
          })),
        })),
    };
  },
};
