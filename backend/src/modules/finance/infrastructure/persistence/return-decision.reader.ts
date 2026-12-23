import {
  ReturnDecisionReader,
  ReturnDecisionRow,
} from '@finance/application/service/return-decision.reader';
import { ReturnDecision } from '@finance/domain/value/return-decision';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import { toStoredReturnDecision } from './customer-account.mapper';

/** (Area 7) the return decisions in force, on `txHost.tx`: a write reads them inside its transaction, under its lock; a page reads them plainly. */
@Injectable()
export class PrismaReturnDecisionReader extends ReturnDecisionReader {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {
    super();
  }

  async inForce(): Promise<ReturnDecisionRow[]> {
    const rows = await this.txHost.tx.customerAccountReturnDecision.findMany({
      where: { undoneAt: null },
      orderBy: [{ detailCode: 'asc' }, { position: 'asc' }],
    });
    return rows.map((row) => toView(row));
  }

  async byIds(ids: readonly string[]): Promise<ReturnDecisionRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.txHost.tx.customerAccountReturnDecision.findMany({
      where: { id: { in: [...ids] } },
      orderBy: [{ detailCode: 'asc' }, { position: 'asc' }],
    });
    return rows.map((row) => toView(row));
  }

  async invoicesDecided(
    proformaReference: string | null,
    references: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (references.length === 0) return new Set();
    const rows = await this.txHost.tx.customerAccountReturnDecision.findMany({
      where: {
        proformaReference,
        invoiceReference: { in: [...references] },
        undoneAt: null,
      },
      select: { invoiceReference: true },
    });
    return new Set(rows.map((row) => row.invoiceReference));
  }
}

function toView(
  row: Parameters<typeof toStoredReturnDecision>[0] & { detailCode: string },
): ReturnDecisionRow {
  return ReturnDecision.fromPersistence(toStoredReturnDecision(row)).view(
    row.detailCode,
  );
}
