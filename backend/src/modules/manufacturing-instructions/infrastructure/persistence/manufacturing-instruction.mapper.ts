import { Identity } from '@framework/domain';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { MiComponentLine } from '@manufacturing-instructions/domain/value/mi-component-line.vo';
import { MiMaterialLine } from '@manufacturing-instructions/domain/value/mi-material-line.vo';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';

// The persistence shape carries only what the domain owns: its code, length,
// its product's snapshot (ADR 0004) and its composition, in order.
// `createdAt`/`updatedAt` are the database's. Nested row ids are absent: the
// domain tracks only the catalog's `componentId`/`materialId` of each line.
export interface MiMaterialRecord {
  materialId: string;
  name: string;
}

export interface MiComponentRecord {
  componentId: string;
  name: string;
  materials: MiMaterialRecord[];
}

export interface ManufacturingInstructionRecord {
  id: string;
  miCode: string;
  standardLength: number;
  productId: string;
  productName: string;
  productCode: string | null;
  components: MiComponentRecord[];
}

export const ManufacturingInstructionMapper = {
  toDomain(record: ManufacturingInstructionRecord): ManufacturingInstruction {
    return ManufacturingInstruction.fromPersistence(
      Identity.fromString(record.id),
      {
        miCode: MiCode.fromString(record.miCode),
        standardLength: StandardLength.of(record.standardLength),
        product: MiProduct.of(
          Identity.fromString(record.productId),
          record.productName,
          record.productCode,
        ),
        components: record.components.map((component) =>
          MiComponentLine.of(
            Identity.fromString(component.componentId),
            component.name,
            component.materials.map((material) =>
              MiMaterialLine.of(
                Identity.fromString(material.materialId),
                material.name,
              ),
            ),
          ),
        ),
      },
    );
  },

  toPersistence(
    entity: ManufacturingInstruction,
  ): ManufacturingInstructionRecord {
    const product = entity.product();
    return {
      id: entity.id.asString(),
      miCode: entity.miCode().asString(),
      standardLength: entity.standardLength().asNumber(),
      productId: product.productId().asString(),
      productName: product.name(),
      productCode: product.code(),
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
