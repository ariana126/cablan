import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { Receipt } from '@finance/domain/value/receipt';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { newestReceiptFirst } from '../newest-receipt-first';
import {
  ReceiptTriageList,
  ReceiptTriageRow,
} from '../receipt-triage.read-model';
import { ListReceiptTriageQuery } from './list-receipt-triage.query';

/**
 * «دریافت پرداخت»: every customer's receipts from the start date on with
 * where their triage stands, newest first. One read of the sales data and one
 * of the accounts; the state and the day are filtered here, and the total is
 * of the pending rows answered. Reading never writes. `SalesDataUnavailable`
 * propagates.
 */
@QueryHandler(ListReceiptTriageQuery)
export class ListReceiptTriageHandler implements IQueryHandler<ListReceiptTriageQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountReader,
  ) {}

  async execute(query: ListReceiptTriageQuery): Promise<ReceiptTriageList> {
    const start = this.startDates.current();
    const receipts = await this.salesDocuments.receiptsSince(start);
    const accounts = await this.accounts.all();
    const accountOf = new Map(
      accounts.map((account) => [account.detailCode(), account]),
    );
    const rows = receipts
      .filter(
        ({ date }) =>
          start.includes(date) &&
          (query.date === null || date.equals(query.date)),
      )
      .map((receipt) =>
        triageRow(receipt, accountOf.get(receipt.customer.detailCode) ?? null),
      )
      .filter(({ state }) => query.state === 'all' || state === query.state)
      .toSorted((left, right) =>
        newestReceiptFirst(left.receipt, right.receipt),
      );
    const pending = rows.filter(({ state }) => state === 'pending');
    return {
      rows,
      pendingTotal: {
        count: pending.length,
        amount: pending.reduce((sum, { receipt }) => sum + receipt.amount, 0n),
      },
    };
  }
}

function triageRow(
  receipt: Receipt,
  account: CustomerAccount | null,
): ReceiptTriageRow {
  if (account === null) {
    return { receipt, state: 'pending', reason: null, version: 0 };
  }
  return {
    receipt,
    state: account.receiptStateOf(receipt.reference),
    reason: account.decisionsOf(receipt.reference).at(-1)?.reason ?? null,
    version: account.version(),
  };
}
