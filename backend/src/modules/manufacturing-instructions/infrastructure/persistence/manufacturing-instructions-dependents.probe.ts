import {
  DependentRecord,
  DependentsProbe,
  RecordReference,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

/**
 * `manufacturing-instructions`' answer to "which of my records reference this
 * one?" (issue #94, ADR 0011): an MI references its product (`product_id`)
 * and every component and material of its composition — kind
 * `manufacturing-instruction`, named by its MI code; a standard BOM
 * references its MI — kind `standard-bom`, named by its MI's code. A
 * standard BOM's own lines mirror its MI's, so they reference nothing the MI
 * does not already. Found by `RecordDependenciesModule` because it extends
 * `DependentsProbe`. On `txHost.tx`, like every read on the write path.
 */
@Injectable()
export class PrismaManufacturingInstructionsDependentsProbe extends DependentsProbe {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async dependentsOf(
    reference: RecordReference,
  ): Promise<readonly DependentRecord[]> {
    switch (reference.type) {
      case 'Material': {
        return this.misWhere({
          components: {
            some: { materials: { some: { materialId: reference.id } } },
          },
        });
      }
      case 'Component': {
        return this.misWhere({
          components: { some: { componentId: reference.id } },
        });
      }
      case 'Product': {
        return this.misWhere({ productId: reference.id });
      }
      case 'ManufacturingInstruction': {
        const standardBoms = await this.txHost.tx.standardBom.findMany({
          where: { manufacturingInstructionId: reference.id },
          select: { manufacturingInstruction: { select: { miCode: true } } },
        });
        return standardBoms.map(({ manufacturingInstruction }) => ({
          kind: 'standard-bom',
          name: manufacturingInstruction.miCode,
        }));
      }
      default: {
        return [];
      }
    }
  }

  private async misWhere(
    where: Prisma.ManufacturingInstructionWhereInput,
  ): Promise<DependentRecord[]> {
    const mis = await this.txHost.tx.manufacturingInstruction.findMany({
      where,
      select: { miCode: true },
      orderBy: { miCode: 'asc' },
    });
    return mis.map(({ miCode }) => ({
      kind: 'manufacturing-instruction',
      name: miCode,
    }));
  }
}
