import {
  CompositionChange,
  CompositionChangePropagator,
  planCompositionChange,
  RecordReference,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * `boms`' snapshots of a product's composition, brought along the System
 * Admin's correction of it (issue #136): every daily BOM of every standard BOM
 * of the product gets each added line **unmeasured** (`weight` null), the
 * replaced components' and materials' ids and names swapped in place (weights
 * kept), and its lines laid out in the corrected order — the same plan the
 * standard BOMs follow (`planCompositionChange`), computed from the change
 * itself, so this does not depend on `manufacturing-instructions`' propagator
 * running first.
 *
 * Only `bom_component`/`bom_material` rows are written: `bom` itself is never
 * touched, so its `updated_at`, review (`approval_status`, `reviewed_by`,
 * `management_note`, `pending_review_changes`), `edit_history`,
 * `registered_by` and `created_at` stay, a reviewed daily BOM is not returned
 * to pending, and nothing is deleted. Written directly, on `txHost.tx`, in the
 * edit's transaction: no aggregate, no event, no audit entry. The product's
 * daily BOMs are found through `standard_bom.product_id` — a read of
 * `manufacturing-instructions`' table, like the other propagators';
 * dependency-cruiser cannot see it. Found by `RecordDependenciesModule`
 * because it extends `CompositionChangePropagator`.
 */
@Injectable()
export class PrismaBomsCompositionChangePropagator extends CompositionChangePropagator {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async propagate(
    reference: RecordReference,
    change: CompositionChange,
  ): Promise<void> {
    if (reference.type !== 'Product') {
      return;
    }
    const db = this.txHost.tx;
    const standardBoms = await db.manufacturingInstruction.findMany({
      where: { productId: reference.id },
      select: { id: true },
    });
    const dailyBoms = await db.bom.findMany({
      where: { standardBomId: { in: standardBoms.map(({ id }) => id) } },
      select: {
        id: true,
        components: {
          select: {
            id: true,
            componentId: true,
            position: true,
            materials: {
              select: { id: true, materialId: true, position: true },
            },
          },
        },
      },
    });

    for (const dailyBom of dailyBoms) {
      const plan = planCompositionChange(dailyBom.components, change);
      for (const { id, componentId, name } of plan.replacedComponents) {
        await db.bomComponent.update({
          where: { id },
          data: { componentId, name },
        });
      }
      for (const { id, materialId, name } of plan.replacedMaterials) {
        await db.bomMaterial.update({
          where: { id },
          data: { materialId, name },
        });
      }
      for (const component of plan.addedComponents) {
        await db.bomComponent.create({
          data: {
            bomId: dailyBom.id,
            componentId: component.componentId,
            name: component.name,
            position: component.position,
            materials: {
              create: component.materials.map(({ position, line }) => ({
                materialId: line.materialId,
                name: line.materialName,
                weight: null,
                position,
              })),
            },
          },
        });
      }
      for (const { componentRowId, position, line } of plan.addedMaterials) {
        await db.bomMaterial.create({
          data: {
            bomComponentId: componentRowId,
            materialId: line.materialId,
            name: line.materialName,
            weight: null,
            position,
          },
        });
      }
      for (const { id, position } of plan.movedComponents) {
        await db.bomComponent.update({ where: { id }, data: { position } });
      }
      for (const { id, position } of plan.movedMaterials) {
        await db.bomMaterial.update({ where: { id }, data: { position } });
      }
    }
  }
}
