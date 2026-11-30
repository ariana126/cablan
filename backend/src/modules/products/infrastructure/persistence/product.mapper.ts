import { Identity } from '@framework/domain';
import { Product } from '@products/domain/product.aggregate';
import { ProductComponentLine } from '@products/domain/value/product-component-line.vo';
import { ProductMaterialLine } from '@products/domain/value/product-material-line.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

// The persistence shape carries only what the domain owns — `id`, `name`,
// its place in the product tree and a nested composition — mirroring
// `ComponentMapper`'s comment. `createdAt`/`updatedAt` are managed entirely by
// the database and never flow through this mapper. Nested `id`s (the
// `product_component`/`product_material` row ids) are deliberately absent:
// the domain never tracks them, only the `componentId`/`materialId` of the
// standalone master row each line was built from — see
// `src/modules/products/CLAUDE.md`.
export interface ProductMaterialRecord {
  materialId: string;
  name: string;
}

export interface ProductComponentRecord {
  componentId: string;
  name: string;
  materials: ProductMaterialRecord[];
}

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
  components: ProductComponentRecord[];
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
      record.components.map((component) =>
        ProductComponentLine.of(
          Identity.fromString(component.componentId),
          component.name,
          component.materials.map((material) =>
            ProductMaterialLine.of(
              Identity.fromString(material.materialId),
              material.name,
            ),
          ),
        ),
      ),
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
      components: entity.components().map((component) => ({
        componentId: component.componentId().asString(),
        name: component.name(),
        materials: component.materials().map((material) => ({
          materialId: material.materialId().asString(),
          name: material.name(),
        })),
      })),
    };
  },
};
