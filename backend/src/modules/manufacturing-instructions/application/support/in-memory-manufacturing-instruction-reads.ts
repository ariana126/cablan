import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import {
  ManufacturingInstructionReadModel,
  MiComponentItem,
  MiMaterialItem,
} from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import {
  StandardBomComponentItem,
  StandardBomMaterialItem,
  StandardBomReadModel,
} from '@manufacturing-instructions/application/queries/list-standard-boms/standard-bom.read-model';
import {
  ManufacturingInstructionFilter,
  ManufacturingInstructionReadRepository,
} from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import {
  StandardBomFilter,
  StandardBomReadRepository,
} from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardBomRegistrationOrder } from '@manufacturing-instructions/domain/value/standard-bom-registration-order';

import {
  InMemoryManufacturingInstructionRepository,
  StoredManufacturingInstruction,
} from './in-memory-manufacturing-instruction-repository';
import { InMemoryStandardBomRepository } from './in-memory-standard-bom-repository';

/**
 * Both read ports, answered from the in-memory write repositories — so a
 * handler spec reads back what its handler wrote, as the Prisma read
 * repositories read the tables the write repositories wrote.
 */
export class InMemoryManufacturingInstructionReads {
  readonly manufacturingInstructions: ManufacturingInstructionReadRepository;
  readonly standardBoms: StandardBomReadRepository;
  /** The MI codes read `FOR SHARE`, in order. */
  readonly lockedForShare: string[] = [];

  constructor(
    mis: InMemoryManufacturingInstructionRepository,
    standardBoms: InMemoryStandardBomRepository,
    unitOfWork: ImmediateUnitOfWork = new ImmediateUnitOfWork(),
  ) {
    const lockedForShare = this.lockedForShare;
    const currentOf = (miId: string): string | null =>
      StandardBomRegistrationOrder.currentOf(
        standardBoms
          .all()
          .filter(
            (standardBom) =>
              standardBom.manufacturingInstructionId().asString() === miId,
          )
          .map((standardBom) =>
            standardBoms.registrationOf(standardBom.id.asString()),
          ),
      );
    const miReadModel = (stored: StoredManufacturingInstruction) => {
      const mi = stored.manufacturingInstruction;
      return new ManufacturingInstructionReadModel(
        mi.id.asString(),
        mi.miCode().asString(),
        mi.standardLength().asNumber(),
        mi.product().productId().asString(),
        mi.product().name(),
        mi.product().code(),
        mi.components().map(
          (component) =>
            new MiComponentItem(
              component.componentId().asString(),
              component.name(),
              component
                .materials()
                .map(
                  (material) =>
                    new MiMaterialItem(
                      material.materialId().asString(),
                      material.name(),
                    ),
                ),
            ),
        ),
        standardBoms
          .all()
          .filter((standardBom) =>
            standardBom.manufacturingInstructionId().equals(mi.id),
          ).length,
        currentOf(mi.id.asString()),
        stored.createdAt.toISOString(),
        stored.updatedAt.toISOString(),
      );
    };
    const standardBomReadModel = (standardBom: StandardBom) => {
      const miId = standardBom.manufacturingInstructionId().asString();
      const mi = mis
        .all()
        .find(
          (each) => each.manufacturingInstruction.id.asString() === miId,
        )?.manufacturingInstruction;
      return new StandardBomReadModel(
        standardBom.id.asString(),
        mi?.miCode().asString() ?? '',
        mi?.standardLength().asNumber() ?? 0,
        standardBom.active(),
        standardBom.description(),
        mi?.product().productId().asString() ?? '',
        mi?.product().name() ?? '',
        standardBom.components().map(
          (component) =>
            new StandardBomComponentItem(
              component.componentId().asString(),
              component.name(),
              component
                .materials()
                .map(
                  (material) =>
                    new StandardBomMaterialItem(
                      material.materialId().asString(),
                      material.name(),
                      material.weight().asGrams(),
                    ),
                ),
            ),
        ),
        mi?.product().code() ?? null,
        miId,
        standardBoms
          .registrationOf(standardBom.id.asString())
          .registeredAt.toISOString(),
        currentOf(miId) === standardBom.id.asString(),
      );
    };

    this.manufacturingInstructions =
      new (class extends ManufacturingInstructionReadRepository {
        list(filter: ManufacturingInstructionFilter) {
          return Promise.resolve(
            mis
              .all()
              .filter(
                (stored) =>
                  filter.productId === undefined ||
                  stored.manufacturingInstruction
                    .product()
                    .productId()
                    .asString() === filter.productId,
              )
              .map((stored) => miReadModel(stored)),
          );
        }

        findById(id: string) {
          const stored = mis
            .all()
            .find((each) => each.manufacturingInstruction.id.asString() === id);
          return Promise.resolve(stored ? miReadModel(stored) : null);
        }

        findByMiCode(miCode: MiCode, forShare = false) {
          if (forShare) {
            if (!unitOfWork.isOpen()) {
              throw new Error('A share lock taken outside a unit of work');
            }
            lockedForShare.push(miCode.asString());
          }
          const stored = mis
            .all()
            .find((each) =>
              each.manufacturingInstruction.miCode().equals(miCode),
            );
          return Promise.resolve(stored ? miReadModel(stored) : null);
        }
      })();

    this.standardBoms = new (class extends StandardBomReadRepository {
      list(filter: StandardBomFilter) {
        return Promise.resolve(
          standardBoms
            .all()
            .filter(
              (standardBom) =>
                filter.manufacturingInstructionId === undefined ||
                standardBom.manufacturingInstructionId().asString() ===
                  filter.manufacturingInstructionId,
            )
            .map((standardBom) => standardBomReadModel(standardBom)),
        );
      }

      findById(id: string) {
        const standardBom = standardBoms
          .all()
          .find((each) => each.id.asString() === id);
        return Promise.resolve(
          standardBom ? standardBomReadModel(standardBom) : null,
        );
      }
    })();
  }
}
