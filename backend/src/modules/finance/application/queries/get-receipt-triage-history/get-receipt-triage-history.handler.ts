import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ReceiptTriageHistoryEntry } from '../receipt-triage.read-model';
import { GetReceiptTriageHistoryQuery } from './get-receipt-triage-history.query';

/**
 * One receipt's decisions, newest first — none without one. From the account
 * alone, so a receipt the sales data moved or dropped keeps its history.
 */
@QueryHandler(GetReceiptTriageHistoryQuery)
export class GetReceiptTriageHistoryHandler implements IQueryHandler<GetReceiptTriageHistoryQuery> {
  constructor(private readonly accounts: CustomerAccountReader) {}

  async execute(
    query: GetReceiptTriageHistoryQuery,
  ): Promise<ReceiptTriageHistoryEntry[]> {
    const account = await this.accounts.find(query.detailCode);
    return (account?.decisionsOf(query.receiptReference) ?? [])
      .toReversed()
      .map(({ by, at, kind, reason }) => ({ by: by.name, at, kind, reason }));
  }
}
