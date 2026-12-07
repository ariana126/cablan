import {
  RegisteredStandardBom,
  StandardBomPinPropagator,
} from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * Late pinning (ADR 0011): every daily BOM of the MI still waiting for a
 * standard BOM is pinned to the one just registered for it, whatever its
 * review status; one already pinned never is. Raw SQL on `txHost.tx`, in the
 * registration's transaction — `updated_at` untouched, no aggregate, no
 * event, no audit entry. `WHERE standard_bom_id IS NULL` is re-checked under
 * each row's lock, so a save of a daily BOM racing it never loses a pin, and
 * this never replaces one (`toUpdateInput`). The application's one
 * `StandardBomPinPropagator`, found by `RecordDependenciesModule`.
 */
@Injectable()
export class PrismaBomsStandardBomPinPropagator extends StandardBomPinPropagator {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async pinWaitingDailyBoms({
    manufacturingInstructionId,
    standardBomId,
  }: RegisteredStandardBom): Promise<void> {
    await this.txHost.tx.$executeRaw`
      UPDATE "bom" SET "standard_bom_id" = ${standardBomId}
      WHERE "manufacturing_instruction_id" = ${manufacturingInstructionId}
        AND "standard_bom_id" IS NULL`;
  }
}
