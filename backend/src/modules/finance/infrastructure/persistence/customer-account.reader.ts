import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { UnitOfWork } from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import {
  CUSTOMER_ACCOUNT_INCLUDE,
  CUSTOMER_ACCOUNT_TOTALS_INCLUDE,
  toAccountState,
} from './customer-account.mapper';

/**
 * (Area 4) customer accounts for the read side. The list
 * reads every account **without its history** — only the row, its
 * settlements, triage decisions, cheque waits, return decisions and opening obligations, what the totals and flags need — so its cost
 * does not grow with the history; a page reads one account whole.
 *
 * An account's rows come from several queries, and it refuses settlements
 * its return decisions do not explain (area 7): each read is on one snapshot,
 * so a decision committed in between is seen whole or not at all.
 */
@Injectable()
export class PrismaCustomerAccountReader extends CustomerAccountReader {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
    private readonly unitOfWork: UnitOfWork,
  ) {
    super();
  }

  async all(): Promise<CustomerAccount[]> {
    const rows = await this.unitOfWork.readOnSnapshot(() =>
      this.txHost.tx.customerAccountRecord.findMany({
        include: CUSTOMER_ACCOUNT_TOTALS_INCLUDE,
        orderBy: { detailCode: 'asc' },
      }),
    );
    return rows.map((row) =>
      CustomerAccount.fromPersistence(toAccountState(row)),
    );
  }

  async find(detailCode: string): Promise<CustomerAccount | null> {
    const row = await this.unitOfWork.readOnSnapshot(() =>
      this.txHost.tx.customerAccountRecord.findUnique({
        where: { detailCode },
        include: CUSTOMER_ACCOUNT_INCLUDE,
      }),
    );
    return row ? CustomerAccount.fromPersistence(toAccountState(row)) : null;
  }
}
