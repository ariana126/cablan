import { Identity } from '@framework/domain';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

// What the domain owns of an attribute; timestamps stay the database's.
export interface ProductAttributeRecord {
  id: string;
  name: string;
  /** Its values, in the order they were added. */
  options: { id: string; name: string }[];
}

export const ProductAttributeMapper = {
  toDomain(record: ProductAttributeRecord): ProductAttribute {
    return ProductAttribute.fromPersistence(
      Identity.fromString(record.id),
      TreeNodeName.fromString(record.name),
      record.options.map(({ id, name }) => ({
        id: Identity.fromString(id),
        name: TreeNodeName.fromString(name),
      })),
    );
  },

  toPersistence(entity: ProductAttribute): ProductAttributeRecord {
    const { id, name, values } = entity.asNamed();
    return { id, name, options: values.map((value) => ({ ...value })) };
  },
};
