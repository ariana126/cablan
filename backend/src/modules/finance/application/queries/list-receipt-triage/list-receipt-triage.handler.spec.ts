import {
  allocatedToSales,
  cheque,
  CUSTOMER_CODE,
  deposit,
} from '@finance/application/support/account-fixtures';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { Receipt } from '@finance/domain/value/receipt';

import { ReceiptTriageList } from '../receipt-triage.read-model';
import { ListReceiptTriageHandler } from './list-receipt-triage.handler';
import { ListReceiptTriageQuery } from './list-receipt-triage.query';

const EVERY_STATE = new ListReceiptTriageQuery('all', null);
const START = '2026-10-23';

function makeSut(...receipts: Receipt[]) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.receives(...receipts);
  const accounts = new InMemoryCustomerAccountRepository();
  const sut = new ListReceiptTriageHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString(START)),
    accounts,
  );
  return { sut, salesDocuments, accounts };
}

function shown({ rows }: ReceiptTriageList): string[] {
  return rows.map(({ receipt }) => receipt.reference);
}

describe('ListReceiptTriageHandler', () => {
  it('orders by date, then voucher, both newest first, then line and cheque number', async () => {
    const day = CalendarDate.fromString('2026-12-17');
    const { sut } = makeSut(
      cheque('99', '10', 1n, { date: day }),
      cheque('99', '9', 1n, { date: day }),
      deposit('520', 1n),
      deposit('99', 1n, { date: day, reference: 'ln-10' }),
      deposit('99', 1n, { date: day, reference: 'ln-9' }),
      deposit('100', 1n, { date: day }),
    );

    expect(shown(await sut.execute(EVERY_STATE))).toEqual([
      'rcp-100-1',
      'ln-9',
      'ln-10',
      'chq-99-9',
      'chq-99-10',
      'rcp-520-1',
    ]);
  });

  it('shows none dated before the start date, though the source answers it', async () => {
    const { sut } = makeSut(
      deposit('1', 1n, { date: CalendarDate.fromString('2026-10-22') }),
      deposit('2', 1n, { date: CalendarDate.fromString(START) }),
    );

    expect(shown(await sut.execute(EVERY_STATE))).toEqual(['rcp-2-1']);
  });

  it('shows a receipt the sales data moved to another customer as pending there, at that account’s version', async () => {
    const moved = deposit('520', 20_000_000n, {
      customer: { detailCode: '02/5/700', name: 'پناهنده' },
    });
    const { sut, accounts } = makeSut(moved);
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
    );

    const { rows } = await sut.execute(EVERY_STATE);

    expect(rows).toEqual([
      { receipt: moved, state: 'pending', reason: null, version: 0 },
    ]);
  });

  it('reads the sales data once, however many customers there are', async () => {
    const { sut, salesDocuments } = makeSut(
      deposit('520', 1n),
      deposit('550', 1n, {
        customer: { detailCode: '02/5/700', name: 'پناهنده' },
      }),
    );

    await sut.execute(EVERY_STATE);

    expect(salesDocuments.receiptReads).toBe(1);
  });
});
