import { Identity } from '@framework/domain';
import { Product } from '@products/domain/product.aggregate';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

// The persistence shape carries only what the domain owns — `id`, `name`
// and its place in the product tree; a product holds no composition since
// ADR 0011 (its MIs do). `createdAt`/`updatedAt` are managed entirely by the
// database and never flow through this mapper.
export interface ProductRecord {
  id: string;
  name: string;
  folderId: string | null;
  // NULL only for a row stored before the product tree and not yet carried
  // over (`Product.code()`); such a row sits at the root, its name its full
  // name.
  code: string | null;
  fullName: string | null;
  fullCode: string | null;
  // Issue #141: 'path' or 'manual' (a check constraint holds it to the two);
  // every row stored before it is 'path'.
  naming: string;
}

export const ProductMapper = {
  toDomain(record: ProductRecord): Product {
    return Product.fromPersistence(
      Identity.fromString(record.id),
      ProductName.fromString(record.name),
      record.code === null ? null : TreeNodeCode.fromString(record.code),
      {
        folderId:
          record.folderId === null
            ? null
            : Identity.fromString(record.folderId),
        fullName: record.fullName ?? record.name,
        fullCode: record.fullCode,
      },
      ProductNaming.fromString(record.naming),
    );
  },

  toPersistence(entity: Product): ProductRecord {
    return {
      id: entity.id.asString(),
      name: entity.name().asString(),
      folderId: entity.folderId()?.asString() ?? null,
      code: entity.code()?.asString() ?? null,
      fullName: entity.code() === null ? null : entity.fullName(),
      fullCode: entity.fullCode(),
      naming: entity.naming().asString(),
    };
  },
};
