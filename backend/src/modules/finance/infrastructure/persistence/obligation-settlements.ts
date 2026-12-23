import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  ObligationSource,
  referencesOf,
} from '@finance/domain/value/account-amounts';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import { obligationOf } from './customer-account.mapper';
import { oneOf } from './proforma-status.mapper';

/** The kinds that settle an obligation, a release paying nothing (area 7b); the others only move credit. */
const SETTLING_KINDS = [
  'allocation',
  'credit-spend',
  'return',
  'release',
] as const;

/**
 * (Area 4, design §5.6–§5.8) the active allocations, credit spends, (area 7) returns and (area 7b) releases on
 * pro-formas' and (area 3b) invoices' obligations, from every customer account — what a document's
 * write decides on, read inside its transaction (`txHost.tx`), so under the
 * customer's or invoice's lock it took it sees every settlement committed before the lock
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
    sources: readonly ObligationSource[],
  ): Promise<ActiveSettlement[]> {
    if (sources.length === 0) return [];
    const rows = await this.txHost.tx.customerAccountSettlement.findMany({
      where: {
        OR: [
          { proformaReference: { in: referencesOf('proforma', sources) } },
          { invoiceReference: { in: referencesOf('invoice', sources) } },
        ],
        kind: { in: [...SETTLING_KINDS] },
        undoneAt: null,
      },
      orderBy: [{ madeAt: 'asc' }, { detailCode: 'asc' }, { position: 'asc' }],
    });
    const waits = await this.awaitedBounces(rows);
    return rows.map(
      (row): ActiveSettlement => ({
        id: row.id,
        kind: oneOf(SETTLING_KINDS, row.kind, 'a kind settling an obligation'),
        accountDetailCode: row.detailCode,
        ...obligationOf(row)!,
        amount: row.amount,
        receiptReference: row.receiptReference,
        awaitedBounces:
          row.receiptReference === null
            ? []
            : waits
                .filter(
                  (wait) =>
                    wait.detailCode === row.detailCode &&
                    wait.receiptReference === row.receiptReference,
                )
                .map((wait) => wait.bounceReference),
        returnDecisionId: row.returnDecisionId,
        at: row.madeAt,
      }),
    );
  }

  /** (Area 5) the bounces the rows' accounts await the collection of, for the receipts they allocate. */
  private async awaitedBounces(
    rows: readonly { detailCode: string; receiptReference: string | null }[],
  ): Promise<
    { detailCode: string; receiptReference: string; bounceReference: string }[]
  > {
    const receipts = new Set(
      rows.flatMap((row) =>
        row.receiptReference === null ? [] : [row.receiptReference],
      ),
    );
    if (receipts.size === 0) return [];
    return this.txHost.tx.customerAccountChequeWait.findMany({
      where: {
        detailCode: { in: [...new Set(rows.map((row) => row.detailCode))] },
        receiptReference: { in: [...receipts] },
      },
      select: {
        detailCode: true,
        receiptReference: true,
        bounceReference: true,
      },
      orderBy: [{ detailCode: 'asc' }, { position: 'asc' }],
    });
  }
}
