import { Identity } from '@framework/domain';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { StandardBomComponentLine } from '@manufacturing-instructions/domain/value/standard-bom-component-line.vo';
import { StandardBomMaterialLine } from '@manufacturing-instructions/domain/value/standard-bom-material-line.vo';
import { Weight } from '@manufacturing-instructions/domain/value/weight.vo';

// The persistence shape carries only what the domain owns: its MI's id
// (ADR 0011 — the MI code, length and product are the MI's), its flag,
// description and weighed lines. `createdAt`/`updatedAt` and
// `registrationSequence` are its registration, stamped by the repository and
// read by `registrationsOf()`. Nested `id`s (the `standard_bom_component`/
// `standard_bom_material` row ids) are deliberately absent: the domain only
// tracks the catalog's `componentId`/`materialId` of each line.
export interface StandardBomMaterialRecord {
  materialId: string;
  name: string;
  weight: number;
}

export interface StandardBomComponentRecord {
  componentId: string;
  name: string;
  materials: StandardBomMaterialRecord[];
}

export interface StandardBomRecord {
  id: string;
  manufacturingInstructionId: string;
  active: boolean;
  description: string | null;
  components: StandardBomComponentRecord[];
}

export const StandardBomMapper = {
  toDomain(record: StandardBomRecord): StandardBom {
    return StandardBom.fromPersistence(Identity.fromString(record.id), {
      manufacturingInstructionId: Identity.fromString(
        record.manufacturingInstructionId,
      ),
      active: record.active,
      description: record.description ?? undefined,
      components: record.components.map((component) =>
        StandardBomComponentLine.of(
          Identity.fromString(component.componentId),
          component.name,
          component.materials.map((material) =>
            StandardBomMaterialLine.of(
              Identity.fromString(material.materialId),
              material.name,
              Weight.ofGrams(material.weight),
            ),
          ),
        ),
      ),
    });
  },

  toPersistence(entity: StandardBom): StandardBomRecord {
    return {
      id: entity.id.asString(),
      manufacturingInstructionId: entity
        .manufacturingInstructionId()
        .asString(),
      active: entity.active(),
      description: entity.description() ?? null,
      components: entity.components().map((component) => ({
        componentId: component.componentId().asString(),
        name: component.name(),
        materials: component.materials().map((material) => ({
          materialId: material.materialId().asString(),
          name: material.name(),
          weight: material.weight().asGrams(),
        })),
      })),
    };
  },
};
