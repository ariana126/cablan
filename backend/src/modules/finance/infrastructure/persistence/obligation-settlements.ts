import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

/**
 * (Area 4, design §5.6–§5.8) the active allocations and credit spends on
 * pro-formas' obligations, from every customer account — what a pro-forma's
 * write decides on, read inside its transaction (`txHost.tx`), so under the
 * customer lock it took it sees every settlement committed before the lock
 * was granted; outside a transaction (a page) it is a plain read.
 */
@Injectable()
export class PrismaObligationSettlements extends ObligationSettlements {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async activeOn(
    proformaReferences: readonly string[],
  ): Promise<ActiveSettlement[]> {
    if (proformaReferences.length === 0) return [];
    const rows = await this.txHost.tx.customerAccountSettlement.findMany({
      where: {
        proformaReference: { in: [...new Set(proformaReferences)] },
        kind: { in: ['allocation', 'credit-spend'] },
        undoneAt: null,
      },
      orderBy: [{ madeAt: 'asc' }, { detailCode: 'asc' }, { position: 'asc' }],
    });
    return rows.map(
      (row): ActiveSettlement => ({
        id: row.id,
        kind: row.kind === 'allocation' ? 'allocation' : 'credit-spend',
        accountDetailCode: row.detailCode,
        proformaReference: row.proformaReference!,
        obligationId: row.obligationId!,
        amount: row.amount,
        receiptReference: row.receiptReference,
        at: row.madeAt,
      }),
    );
  }
}
