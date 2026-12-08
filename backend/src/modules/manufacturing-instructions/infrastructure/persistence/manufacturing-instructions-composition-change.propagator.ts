import {
  CompositionChange,
  CompositionChangePlan,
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
 * `manufacturing-instructions`' copies of an MI's composition, brought along
 * the System Admin's correction of it (issues #136, #147, ADR 0011): every
 * standard BOM of the MI gets each added line with *its own* standard weight
 * (as `AddedLineWeights` checked it — every weight is checked before anything
 * is written, and a refusal rolls the whole edit back), the replaced
 * components' and materials' ids and names swapped in place (weights kept),
 * its lines laid out in the corrected order (`planCompositionChange`), and —
 * a standard BOM mirrors its MI — the rows of every removed line deleted (a
 * removed component's materials with it, by the cascade). A line removed and
 * added again keeps its row, taking the weight given for it.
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
    if (reference.type !== 'ManufacturingInstruction') {
      return;
    }
    const db = this.txHost.tx;
    const standardBoms = await db.standardBom.findMany({
      where: { manufacturingInstructionId: reference.id },
      orderBy: [{ createdAt: 'desc' }, { registrationSequence: 'desc' }],
      select: {
        id: true,
        createdAt: true,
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
    const weights = AddedLineWeights.of(
      change,
      standardBoms.map(({ id, createdAt }) => ({
        id,
        registeredAt: createdAt,
      })),
    );

    for (const standardBom of standardBoms) {
      const plan = planCompositionChange(standardBom.components, change);
      for (const { id, componentId, name } of plan.replacedComponents) {
        await db.standardBomComponent.update({
          where: { id },
          data: { componentId, name },
        });
      }
      for (const { id, materialId, name } of plan.replacedMaterials) {
        await db.standardBomMaterial.update({
          where: { id },
          data: { materialId, name },
        });
      }
      for (const component of plan.addedComponents) {
        await db.standardBomComponent.create({
          data: {
            standardBomId: standardBom.id,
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
        await db.standardBomMaterial.create({
          data: {
            standardBomComponentId: componentRowId,
            materialId: line.materialId,
            name: line.materialName,
            weight: weights.weightFor(standardBom.id, line),
            position,
          },
        });
      }
      for (const { id, position } of plan.movedComponents) {
        await db.standardBomComponent.update({
          where: { id },
          data: { position },
        });
      }
      for (const { id, position } of plan.movedMaterials) {
        await db.standardBomMaterial.update({
          where: { id },
          data: { position },
        });
      }
      await this.removeLines(standardBom.id, plan, weights);
    }
  }

  /**
   * Issue #147: the rows of the removed lines deleted — a component's
   * materials by the cascade — and a line removed and added again re-weighed
   * instead. Last, since the plan has laid the removed rows out after the
   * kept ones.
   */
  private async removeLines(
    standardBomId: string,
    plan: CompositionChangePlan,
    weights: AddedLineWeights,
  ): Promise<void> {
    const db = this.txHost.tx;
    for (const { id, line } of plan.readdedMaterials) {
      await db.standardBomMaterial.update({
        where: { id },
        data: {
          name: line.materialName,
          weight: weights.weightFor(standardBomId, line),
        },
      });
    }
    await db.standardBomMaterial.deleteMany({
      where: { id: { in: plan.removedMaterials.map(({ id }) => id) } },
    });
    await db.standardBomComponent.deleteMany({
      where: { id: { in: plan.removedComponents.map(({ id }) => id) } },
    });
  }
}
