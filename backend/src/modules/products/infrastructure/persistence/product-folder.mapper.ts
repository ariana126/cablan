import { Identity } from '@framework/domain';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

// What the domain owns of a folder; timestamps stay the database's.
export interface ProductFolderRecord {
  id: string;
  parentId: string | null;
  name: string;
  code: string;
}

export const ProductFolderMapper = {
  toDomain(record: ProductFolderRecord): ProductFolder {
    return ProductFolder.fromPersistence(
      Identity.fromString(record.id),
      record.parentId === null ? null : Identity.fromString(record.parentId),
      TreeNodeName.fromString(record.name),
      TreeNodeCode.fromString(record.code),
    );
  },

  toPersistence(entity: ProductFolder): ProductFolderRecord {
    return {
      id: entity.id.asString(),
      parentId: entity.parentId()?.asString() ?? null,
      name: entity.name().asString(),
      code: entity.code().asString(),
    };
  },
};
