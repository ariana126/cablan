import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';

import {
  CUSTOMER_ACCOUNT_INCLUDE,
  CUSTOMER_ACCOUNT_TOTALS_INCLUDE,
  toAccountState,
} from './customer-account.mapper';

/**
 * (Area 4) customer accounts for the read side, on `PrismaService`. The list
 * reads every account **without its history** — only the row, its
 * settlements, set-asides and cheque waits, what the totals and flags need — so its cost
 * does not grow with the history; a page reads one account whole.
 */
@Injectable()
export class PrismaCustomerAccountReader extends CustomerAccountReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<CustomerAccount[]> {
    const rows = await this.prisma.customerAccountRecord.findMany({
      include: CUSTOMER_ACCOUNT_TOTALS_INCLUDE,
      orderBy: { detailCode: 'asc' },
    });
    return rows.map((row) =>
      CustomerAccount.fromPersistence(toAccountState(row)),
    );
  }

  async find(detailCode: string): Promise<CustomerAccount | null> {
    const row = await this.prisma.customerAccountRecord.findUnique({
      where: { detailCode },
      include: CUSTOMER_ACCOUNT_INCLUDE,
    });
    return row ? CustomerAccount.fromPersistence(toAccountState(row)) : null;
  }
}
