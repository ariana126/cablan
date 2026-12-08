import {
  CorrectableFields,
  CorrectionPropagator,
  RecordCorrection,
  RecordReference,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * `boms`' snapshots of a corrected name (issue #110): a daily BOM's
 * `product_name`, and its composition's component and material names; an
 * order's MI codes' `product_name`; — issue #101 — a daily BOM's
 * `order_number`, when the System Admin renumbers its order; — issue
 * #126, ADR 0011 — a daily BOM's `standard_length`, when the System Admin
 * corrects its MI's; and — issue #147 — a daily BOM's `mi_code`,
 * `product_name` and `product_code`, and its order lines' `mi_code` and
 * `product_id`/`product_name`/`product_code`, when he corrects its MI's
 * code or moves the MI to another product.
 * Nothing else of a daily BOM moves — not its weights, its review (status,
 * reviewer, note, pending review edits) or its edit history, whose stored
 * lines are history and keep the names they were written with. A reviewed
 * daily BOM is not returned to pending. Rewritten directly, on `txHost.tx`,
 * in the correction's transaction — no aggregate, no event; the product
 * name, the order number and the standard length through raw SQL,
 * so `bom.updated_at` (which a pre-#73 pending review edit is dated by)
 * keeps its value.
 *
 * A daily BOM stores its MI's id, not its product's, so the product is found
 * through `manufacturing_instruction.product_id` — a read of
 * `manufacturing-instructions`' table, like the dashboard's (see this
 * module's CLAUDE.md); dependency-cruiser cannot see it. And it stores its
 * order's number, not its id, so the daily BOMs of a renumbered order are
 * those holding the number it had (`before`). Found by
 * `RecordDependenciesModule` because it extends `CorrectionPropagator`.
 */
@Injectable()
export class PrismaBomsCorrectionPropagator extends CorrectionPropagator {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async propagate(
    reference: RecordReference,
    correction: RecordCorrection,
    before: CorrectableFields,
  ): Promise<void> {
    if (reference.type === 'ManufacturingInstruction') {
      await this.propagateMiCorrection(reference.id, correction);
      return;
    }
    if (reference.type === 'Product') {
      await this.propagateProductCorrection(reference.id, correction);
      return;
    }
    const { name } = correction;
    if (name === undefined) {
      return;
    }
    const db = this.txHost.tx;
    switch (reference.type) {
      case 'Component': {
        await db.bomComponent.updateMany({
          where: { componentId: reference.id },
          data: { name },
        });
        return;
      }
      case 'Material': {
        await db.bomMaterial.updateMany({
          where: { materialId: reference.id },
          data: { name },
        });
        return;
      }
      case 'order': {
        await db.$executeRaw`
          UPDATE "bom" SET "order_number" = ${name}
          WHERE "order_number" = ${before.name}`;
        return;
      }
      default: {
        return;
      }
    }
  }

  /**
   * A product's correction carries its full name and full code (the product
   * tree): `name` the full name its daily BOMs and order MI codes show,
   * `code` the full code — each only when it changed. Raw SQL on `bom`, so
   * its `updated_at` keeps its value.
   */
  private async propagateProductCorrection(
    productId: string,
    { name, code }: RecordCorrection,
  ): Promise<void> {
    const db = this.txHost.tx;
    if (name !== undefined) {
      await db.$executeRaw`
        UPDATE "bom" SET "product_name" = ${name}
        WHERE "manufacturing_instruction_id" IN (
          SELECT "id" FROM "manufacturing_instruction"
          WHERE "product_id" = ${productId}
        )`;
      await db.orderMiCode.updateMany({
        where: { productId },
        data: { productName: name },
      });
    }
    if (code !== undefined) {
      await db.$executeRaw`
        UPDATE "bom" SET "product_code" = ${code}
        WHERE "manufacturing_instruction_id" IN (
          SELECT "id" FROM "manufacturing_instruction"
          WHERE "product_id" = ${productId}
        )`;
      await db.orderMiCode.updateMany({
        where: { productId },
        data: { productCode: code },
      });
    }
  }

  /**
   * Issues #126 and #147, ADR 0011: the System Admin's correction of an MI in
   * use rewrites what its daily BOMs and order lines cloned of it — its
   * standard length, its MI code, its product (id, full name and full code,
   * whole) — through raw SQL on `bom`, so its `updated_at` keeps its value,
   * and nothing else of them. The dashboard, the report and the export read
   * these columns (and the MI's own `product_id`), so its daily BOMs show
   * under the product it now makes.
   */
  private async propagateMiCorrection(
    manufacturingInstructionId: string,
    { name, standardLength, product }: RecordCorrection,
  ): Promise<void> {
    const db = this.txHost.tx;
    if (standardLength !== undefined) {
      await db.$executeRaw`
        UPDATE "bom" SET "standard_length" = ${standardLength}
        WHERE "manufacturing_instruction_id" = ${manufacturingInstructionId}`;
    }
    if (name !== undefined) {
      await db.$executeRaw`
        UPDATE "bom" SET "mi_code" = ${name}
        WHERE "manufacturing_instruction_id" = ${manufacturingInstructionId}`;
      await db.orderMiCode.updateMany({
        where: { manufacturingInstructionId },
        data: { miCode: name },
      });
    }
    if (product !== undefined) {
      await db.$executeRaw`
        UPDATE "bom"
        SET "product_name" = ${product.name}, "product_code" = ${product.code}
        WHERE "manufacturing_instruction_id" = ${manufacturingInstructionId}`;
      // `bom_order_mi_code` carries no `updated_at`.
      await db.orderMiCode.updateMany({
        where: { manufacturingInstructionId },
        data: {
          productId: product.id,
          productName: product.name,
          productCode: product.code,
        },
      });
    }
  }
}
