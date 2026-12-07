import { PrismaService } from '@framework/infrastructure';
import {
  StandardBomComponentItem,
  StandardBomMaterialItem,
  StandardBomReadModel,
} from '@manufacturing-instructions/application/queries/list-standard-boms/standard-bom.read-model';
import {
  StandardBomFilter,
  StandardBomReadRepository,
} from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import { currentStandardBomIdsOf } from './current-standard-boms';

const READ_INCLUDE = {
  manufacturingInstruction: true,
  components: {
    orderBy: { position: 'asc' },
    include: { materials: { orderBy: { position: 'asc' } } },
  },
} as const;

type StandardBomRow = Prisma.StandardBomGetPayload<{
  include: typeof READ_INCLUDE;
}>;

/**
 * The standard BOM read side: its MI's code, length and product read through
 * its MI, its weighed lines in the MI's order, its registration instant and
 * whether it is its MI's current one. Sorted by MI code, then in
 * registration order («به ترتیب ثبت»), its MI's current one last.
 */
@Injectable()
export class PrismaStandardBomReadRepository extends StandardBomReadRepository {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async list(filter: StandardBomFilter): Promise<StandardBomReadModel[]> {
    const rows = await this.txHost.tx.standardBom.findMany({
      where:
        filter.manufacturingInstructionId === undefined
          ? {}
          : { manufacturingInstructionId: filter.manufacturingInstructionId },
      include: READ_INCLUDE,
      orderBy: [
        { manufacturingInstruction: { miCode: 'asc' } },
        { createdAt: 'asc' },
        { registrationSequence: 'asc' },
      ],
    });
    return this.readModelsOf(rows);
  }

  async findById(id: string): Promise<StandardBomReadModel | null> {
    const row = await this.txHost.tx.standardBom.findUnique({
      where: { id },
      include: READ_INCLUDE,
    });
    if (row === null) {
      return null;
    }
    const [readModel] = await this.readModelsOf([row]);
    return readModel ?? null;
  }

  private async readModelsOf(
    rows: StandardBomRow[],
  ): Promise<StandardBomReadModel[]> {
    const current = await currentStandardBomIdsOf(this.txHost.tx, [
      ...new Set(rows.map((row) => row.manufacturingInstructionId)),
    ]);
    return rows.map((row) => {
      const mi = row.manufacturingInstruction;
      return new StandardBomReadModel(
        row.id,
        mi.miCode,
        mi.standardLength,
        row.active,
        row.description ?? undefined,
        mi.productId,
        mi.productName,
        row.components.map(
          (component) =>
            new StandardBomComponentItem(
              component.componentId,
              component.name,
              component.materials.map(
                (material) =>
                  new StandardBomMaterialItem(
                    material.materialId,
                    material.name,
                    material.weight,
                  ),
              ),
            ),
        ),
        mi.productCode,
        row.manufacturingInstructionId,
        row.createdAt.toISOString(),
        current.get(row.manufacturingInstructionId) === row.id,
      );
    });
  }
}
