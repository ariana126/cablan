import {
  CompositionChange,
  CompositionChangePropagator,
  planCompositionChange,
  RecordReference,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { AddedLineWeights } from '@manufacturing-instructions/application/service/added-line-weights';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * `manufacturing-instructions`' snapshots of a product's composition, brought
 * along the System Admin's correction of it (issue #136): every standard BOM
 * of the product gets each added line with *its own* standard weight (as
 * `AddedLineWeights` checked it — every weight is checked before anything is
 * written, and a refusal rolls the whole edit back), the replaced components'
 * and materials' ids and names swapped in place (weights kept), and its lines
 * laid out in the corrected order (`planCompositionChange`).
 *
 * Only `standard_bom_component`/`standard_bom_material` rows are written —
 * they carry no `updated_at`, and `standard_bom` itself is never touched, so
 * its `updated_at` stays. Written directly, on `txHost.tx`, in the edit's
 * transaction: no aggregate, no event, no audit entry. It reads only this
 * module's tables, so `boms`' propagator neither depends on it nor on running
 * after it. Found by `RecordDependenciesModule` because it extends
 * `CompositionChangePropagator`.
 */
@Injectable()
export class PrismaManufacturingInstructionsCompositionChangePropagator extends CompositionChangePropagator {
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
      orderBy: { miCode: 'asc' },
      select: {
        id: true,
        miCode: true,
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
    // Before any write: a missing weight refuses the whole correction.
    const weights = AddedLineWeights.of(change, standardBoms);

    for (const standardBom of standardBoms) {
      const plan = planCompositionChange(standardBom.components, change);
      for (const { id, componentId, name } of plan.replacedComponents) {
        await db.manufacturingInstructionComponent.update({
          where: { id },
          data: { componentId, name },
        });
      }
      for (const { id, materialId, name } of plan.replacedMaterials) {
        await db.manufacturingInstructionMaterial.update({
          where: { id },
          data: { materialId, name },
        });
      }
      for (const component of plan.addedComponents) {
        await db.manufacturingInstructionComponent.create({
          data: {
            manufacturingInstructionId: standardBom.id,
            componentId: component.componentId,
            name: component.name,
            position: component.position,
            materials: {
              create: component.materials.map(({ position, line }) => ({
                materialId: line.materialId,
                name: line.materialName,
                weight: weights.weightFor(standardBom.id, line),
                position,
              })),
            },
          },
        });
      }
      for (const { componentRowId, position, line } of plan.addedMaterials) {
        await db.manufacturingInstructionMaterial.create({
          data: {
            manufacturingInstructionComponentId: componentRowId,
            materialId: line.materialId,
            name: line.materialName,
            weight: weights.weightFor(standardBom.id, line),
            position,
          },
        });
      }
      for (const { id, position } of plan.movedComponents) {
        await db.manufacturingInstructionComponent.update({
          where: { id },
          data: { position },
        });
      }
      for (const { id, position } of plan.movedMaterials) {
        await db.manufacturingInstructionMaterial.update({
          where: { id },
          data: { position },
        });
      }
    }
  }
}
