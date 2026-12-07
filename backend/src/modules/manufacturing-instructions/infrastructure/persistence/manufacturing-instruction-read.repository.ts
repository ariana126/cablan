import { PrismaService } from '@framework/infrastructure';
import {
  ManufacturingInstructionReadModel,
  MiComponentItem,
  MiMaterialItem,
} from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import {
  ManufacturingInstructionFilter,
  ManufacturingInstructionReadRepository,
} from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import { currentStandardBomIdsOf } from './current-standard-boms';
import { MI_COMPOSITION_INCLUDE } from './manufacturing-instruction.repository';

type MiRow = Prisma.ManufacturingInstructionGetPayload<{
  include: {
    components: { include: { materials: true } };
    _count: { select: { standardBoms: true } };
  };
}>;

const READ_INCLUDE = {
  ...MI_COMPOSITION_INCLUDE,
  _count: { select: { standardBoms: true } },
} as const;

/**
 * The MI read side, with each MI's standard BOM count and current standard
 * BOM. On `txHost.tx` — the caller's transaction inside a unit of work,
 * `PrismaService` outside one — so a `FOR SHARE` read holds until the unit
 * of work that asked for it ends.
 */
@Injectable()
export class PrismaManufacturingInstructionReadRepository extends ManufacturingInstructionReadRepository {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async list(
    filter: ManufacturingInstructionFilter,
  ): Promise<ManufacturingInstructionReadModel[]> {
    const rows = await this.txHost.tx.manufacturingInstruction.findMany({
      where:
        filter.productId === undefined ? {} : { productId: filter.productId },
      include: READ_INCLUDE,
      orderBy: { miCode: 'asc' },
    });
    return this.readModelsOf(rows);
  }

  async findById(
    id: string,
  ): Promise<ManufacturingInstructionReadModel | null> {
    const row = await this.txHost.tx.manufacturingInstruction.findUnique({
      where: { id },
      include: READ_INCLUDE,
    });
    if (row === null) {
      return null;
    }
    const [readModel] = await this.readModelsOf([row]);
    return readModel ?? null;
  }

  /**
   * `forShare`: the row held `FOR SHARE` first, on the caller's transaction,
   * against a standard BOM registered or deleted meanwhile (its MI held
   * `FOR UPDATE`) — which then either committed first and is read here, or
   * waits for the caller's unit of work.
   */
  async findByMiCode(
    miCode: MiCode,
    forShare = false,
  ): Promise<ManufacturingInstructionReadModel | null> {
    if (forShare) {
      await this.txHost.tx.$queryRaw`
        SELECT "id" FROM "manufacturing_instruction"
         WHERE "mi_code" = ${miCode.asString()}
           FOR SHARE`;
    }
    const row = await this.txHost.tx.manufacturingInstruction.findUnique({
      where: { miCode: miCode.asString() },
      include: READ_INCLUDE,
    });
    if (row === null) {
      return null;
    }
    const [readModel] = await this.readModelsOf([row]);
    return readModel ?? null;
  }

  private async readModelsOf(
    rows: MiRow[],
  ): Promise<ManufacturingInstructionReadModel[]> {
    const current = await currentStandardBomIdsOf(
      this.txHost.tx,
      rows.map((row) => row.id),
    );
    return rows.map(
      (row) =>
        new ManufacturingInstructionReadModel(
          row.id,
          row.miCode,
          row.standardLength,
          row.productId,
          row.productName,
          row.productCode,
          row.components.map(
            (component) =>
              new MiComponentItem(
                component.componentId,
                component.name,
                component.materials.map(
                  (material) =>
                    new MiMaterialItem(material.materialId, material.name),
                ),
              ),
          ),
          row._count.standardBoms,
          current.get(row.id) ?? null,
          row.createdAt.toISOString(),
          row.updatedAt.toISOString(),
        ),
    );
  }
}
