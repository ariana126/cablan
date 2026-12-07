import {
  CompositionOrderPropagator,
  RecordReference,
  repositionedComponentLines,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * `boms`' clones of an MI's component order (issue #122, ADR 0011): the
 * `position` of the components of every daily BOM made by the reordered MI,
 * matched by component id (a component the MI no longer has keeps its
 * relative place after the others). Nothing else of a daily BOM moves — not its materials, weights,
 * review or edit history — and `bom.updated_at` is untouched, since only
 * `bom_component` rows are written. Rewritten directly, on `txHost.tx`, in
 * the edit's transaction — no aggregate, no event, no audit entry.
 *
 * A daily BOM stores its MI's id, so its MI's daily BOMs are found on its
 * own table, pinned or not. Found by `RecordDependenciesModule`
 * because it extends `CompositionOrderPropagator`.
 */
@Injectable()
export class PrismaBomsCompositionOrderPropagator extends CompositionOrderPropagator {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async propagate(
    reference: RecordReference,
    orderedComponentIds: readonly string[],
  ): Promise<void> {
    if (reference.type !== 'ManufacturingInstruction') {
      return;
    }
    const db = this.txHost.tx;
    const lines = await db.bomComponent.findMany({
      where: { bom: { manufacturingInstructionId: reference.id } },
      select: { id: true, bomId: true, componentId: true, position: true },
    });
    const moves = repositionedComponentLines(
      lines.map((line) => ({
        id: line.id,
        parentId: line.bomId,
        componentId: line.componentId,
        position: line.position,
      })),
      orderedComponentIds,
    );
    for (const { id, position } of moves) {
      await db.bomComponent.update({ where: { id }, data: { position } });
    }
  }
}
