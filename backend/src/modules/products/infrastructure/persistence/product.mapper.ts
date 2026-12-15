import { Identity } from '@framework/domain';
import { Product } from '@products/domain/product.aggregate';
import { ProductClassification } from '@products/domain/value/product-classification.vo';
import { ProductFullName } from '@products/domain/value/product-full-name.vo';
import {
  PRODUCT_NAMINGS,
  ProductNaming,
} from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

// The persistence shape carries only what the domain owns.
// `createdAt`/`updatedAt` are managed entirely by the database and never flow
// through this mapper.
export interface ProductRecord {
  id: string;
  /** What was typed: the full name of a manually named one, else empty. */
  name: string;
  folderId: string | null;
  // NULL only for a row stored before the product tree and not yet carried
  // over (`Product.code()`); such a row sits at the root, its name its full
  // name.
  code: string | null;
  fullName: string | null;
  fullCode: string | null;
  // 'automatic' or 'manual' (a check constraint holds it to the two).
  naming: string;
  /** NULL for a product carried over from before families (issue #149). */
  familyId: string | null;
  attributeValues: { attributeId: string; valueId: string }[];
}

function namingOf({ id, naming }: ProductRecord): ProductNaming {
  const known = PRODUCT_NAMINGS.find((each) => each === naming);
  if (known === undefined) {
    throw new Error(`Product ${id} has an unknown naming: ${naming}`);
  }
  return known;
}

export const ProductMapper = {
  toDomain(record: ProductRecord): Product {
    return Product.fromPersistence(
      Identity.fromString(record.id),
      ProductFullName.fromStored(
        record.fullName ?? record.name,
        namingOf(record),
      ),
      record.code === null ? null : TreeNodeCode.fromStored(record.code),
      {
        folderId:
          record.folderId === null
            ? null
            : Identity.fromString(record.folderId),
        fullCode: record.fullCode,
      },
      record.familyId === null
        ? null
        : ProductClassification.of(
            Identity.fromString(record.familyId),
            record.attributeValues,
          ),
    );
  },

  toPersistence(entity: Product): ProductRecord {
    const classification = entity.classification();
    return {
      id: entity.id.asString(),
      name: entity.fullName().typedName(),
      folderId: entity.folderId()?.asString() ?? null,
      code: entity.code()?.asString() ?? null,
      fullName: entity.code() === null ? null : entity.fullName().asString(),
      fullCode: entity.fullCode(),
      naming: entity.fullName().naming(),
      familyId: classification?.familyId().asString() ?? null,
      attributeValues: [...(classification?.values() ?? [])],
    };
  },
};
