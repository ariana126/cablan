import {
  CorrectionPropagator,
  RecordCorrection,
  RecordReference,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * `manufacturing-instructions`' snapshots of a corrected name (issue #110,
 * ADR 0011): an MI's `product_name`/`product_code` (its product's full name
 * and code, carried by the product tree's corrections too), and the
 * component and material names of every MI's and standard BOM's
 * composition. Weights, MI codes and the active flag are never touched.
 * Rewritten directly, on `txHost.tx`, in the correction's transaction — no
 * aggregate, no event. The MI's product snapshot goes through raw SQL so its
 * `updated_at` keeps its value: a correction is not an edit of the MI. Found
 * by `RecordDependenciesModule` because it extends `CorrectionPropagator`.
 */
@Injectable()
export class PrismaManufacturingInstructionsCorrectionPropagator extends CorrectionPropagator {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async propagate(
    reference: RecordReference,
    { name, code }: RecordCorrection,
  ): Promise<void> {
    const db = this.txHost.tx;
    if (reference.type === 'Product') {
      // A product's correction carries its full name and full code (the
      // product tree), each only when it changed.
      if (name !== undefined) {
        await db.$executeRaw`
          UPDATE "manufacturing_instruction" SET "product_name" = ${name}
          WHERE "product_id" = ${reference.id}`;
      }
      if (code !== undefined) {
        await db.$executeRaw`
          UPDATE "manufacturing_instruction" SET "product_code" = ${code}
          WHERE "product_id" = ${reference.id}`;
      }
      return;
    }
    if (name === undefined) {
      return;
    }
    switch (reference.type) {
      case 'Component': {
        await db.manufacturingInstructionComponent.updateMany({
          where: { componentId: reference.id },
          data: { name },
        });
        await db.standardBomComponent.updateMany({
          where: { componentId: reference.id },
          data: { name },
        });
        return;
      }
      case 'Material': {
        await db.manufacturingInstructionMaterial.updateMany({
          where: { materialId: reference.id },
          data: { name },
        });
        await db.standardBomMaterial.updateMany({
          where: { materialId: reference.id },
          data: { name },
        });
        return;
      }
      default: {
        return;
      }
    }
  }
}
