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
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { receiptsToSales } from '@finance/domain/value/receipts-to-sales';
import { byDate } from '@finance/domain/value/sales-plan';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { bouncedChequeFlagOf } from '../account-standing';
import { ChequeList, ChequeListItem } from '../cheque.read-model';
import { groupedBy } from '../grouped-by';
import { ListChequesQuery } from './list-cheques.query';

/**
 * «چک‌های دریافتی» (area 8, design §5.3): every split cheque received from
 * the start date on and allocated to sales, whatever its state, with what its
 * customer's account has left of it. One read of the receipts and one of the accounts. Reading
 * never writes. `SalesDataUnavailable` propagates.
 */
@QueryHandler(ListChequesQuery)
export class ListChequesHandler implements IQueryHandler<ListChequesQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<ChequeList> {
    const start = this.startDates.current();
    const answered = await this.salesDocuments.receiptsSince(start);
    const receipts = answered.filter(({ date }) => start.includes(date));
    const heldBy = groupedBy(receipts, ({ customer }) => customer.detailCode);
    const stored = await this.accounts.all();
    const toSales = stored.flatMap((account) =>
      receiptsToSales(heldBy.get(account.detailCode()) ?? [], account).map(
        (receipt) => ({ receipt, account }),
      ),
    );
    const mismatched = toSales
      .map(({ receipt }) => receipt)
      .filter(({ chequeMismatch }) => chequeMismatch);
    return {
      receivedFrom: CalendarDate.fromString(start.asString()),
      today: CalendarDate.inTehranOf(this.clock.now()),
      mismatchedLines: {
        count: mismatched.length,
        amount: mismatched.reduce((sum, { amount }) => sum + amount, 0n),
      },
      items: toSales
        .flatMap(({ receipt, account }) => chequeItem(receipt, account))
        .toSorted(byDueDate),
    };
  }
}

/** None for a receipt that is no split cheque. */
function chequeItem(
  receipt: Receipt,
  account: CustomerAccount,
): ChequeListItem[] {
  const { reference, cheque, amount } = receipt;
  if (cheque === null) return [];
  const bounce = bounceOf(receipt);
  return [
    {
      reference,
      number: cheque.number,
      customer: receipt.customer,
      receivedOn: receipt.date,
      dueDate: cheque.dueDate,
      amount,
      unallocated: account.receiptAmounts(reference, amount, bounce !== null)
        .unallocated,
      state: cheque.standing.state,
      bouncedOn: bounce?.on ?? null,
      flag: bouncedChequeFlagOf(account, receipt),
    },
  ];
}

function byDueDate(left: ChequeListItem, right: ChequeListItem): number {
  return (
    byDate(left.dueDate, right.dueDate) ||
    numeric(left.number, right.number) ||
    numeric(left.reference, right.reference)
  );
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
