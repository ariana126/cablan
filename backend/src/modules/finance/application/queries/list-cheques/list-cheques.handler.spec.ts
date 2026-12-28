import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  prepaymentOf,
  standingAt,
} from '@finance/application/support/account-fixtures';
import { approvedWithBrdTerms } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { CHEQUE_STATES } from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { Receipt } from '@finance/domain/value/receipt';

import { ListChequesHandler } from './list-cheques.handler';

const day = (iso: string) => CalendarDate.fromString(iso);
const AT = new Date('2026-12-16T06:30:00.000Z');
const CONTEXT = {
  by: { userId: 'u', name: 'یاشار' },
  at: AT,
  customerName: CUSTOMER_NAME,
};
const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };
const RECEIVED = cheque('530', '594227', 8_000_000n);

const dueOn = (receipt: Receipt, due: string): Receipt => ({
  ...receipt,
  cheque: { ...receipt.cheque!, dueDate: day(due) },
});

/** A line unlike its voucher's cheques. */
const mismatched = (voucher: string, amount: bigint) =>
  deposit(voucher, amount, { kind: 'cheque', chequeMismatch: true });

/** The receipts in the sales data, each allocated to sales on the customer's account. */
function makeSut(...receipts: Receipt[]) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.receives(...receipts);
  const accounts = new InMemoryCustomerAccountRepository();
  accounts.holds(
    allocatedToSales(
      CustomerAccount.opened(CUSTOMER_CODE),
      ...receipts.map(({ reference }) => reference),
    ),
  );
  const sut = new ListChequesHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    accounts,
    new FixedClock(new Date('2026-12-30T21:00:00.000Z')),
  );
  return { sut, salesDocuments, accounts };
}

/** The customer's account with 5,000,000 of the cheque allocated. */
function accountUsing(receipt: Receipt): CustomerAccount {
  return accountSettling(
    prepaymentOf(approvedWithBrdTerms(AT)),
    5_000_000n,
    AT,
    CUSTOMER_CODE,
    undefined,
    receipt,
  );
}

/** The customer's account with the cheque and `toSales` allocated to sales, `receipt` set aside. */
function accountSettingAside(
  receipt: Receipt,
  ...toSales: string[]
): CustomerAccount {
  const account = allocatedToSales(
    CustomerAccount.opened(CUSTOMER_CODE),
    RECEIVED.reference,
    ...toSales,
  );
  account.setAsideReceipt(
    account.version(),
    receipt.reference,
    receipt,
    'تعدیل مس',
    CONTEXT,
  );
  account.releaseEvents();
  return account;
}

describe('ListChequesHandler', () => {
  it('lists the cheques alone, with the start date and today in Tehran', async () => {
    const { sut } = makeSut(deposit('520', 20_000_000n), RECEIVED);

    expect(await sut.execute()).toEqual({
      receivedFrom: day('2026-10-23'),
      today: day('2026-12-31'),
      mismatchedLines: { count: 0, amount: 0n },
      items: [
        {
          reference: 'chq-530-594227',
          number: '594227',
          customer: { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME },
          receivedOn: day('2026-12-15'),
          dueDate: day('2026-10-18'),
          amount: 8_000_000n,
          unallocated: 8_000_000n,
          state: 'in-hand',
          bouncedOn: null,
          flag: null,
        },
      ],
    });
  });

  it.each(CHEQUE_STATES)('gives one %s as it is', async (state) => {
    const { sut } = makeSut(standingAt(RECEIVED, { state, bounce: null }));

    const { items } = await sut.execute();

    expect(items).toMatchObject([{ state, bouncedOn: null }]);
  });

  it('gives the day of a bounce in force, sent out again since too', async () => {
    const bounce = { reference: 'mv-3', on: day('2026-12-23') };
    const { sut } = makeSut(
      standingAt(RECEIVED, { state: 'bounced', bounce }),
      standingAt(cheque('531', '594228', 1n), {
        state: 'in-collection',
        bounce,
      }),
    );

    const { items } = await sut.execute();

    expect(items).toMatchObject([
      { state: 'bounced', bouncedOn: day('2026-12-23'), unallocated: 0n },
      { state: 'in-collection', bouncedOn: day('2026-12-23'), unallocated: 0n },
    ]);
  });

  it('orders by due date, then number read as a number, then reference', async () => {
    const { sut } = makeSut(
      dueOn(cheque('530', '100', 1n), '2027-01-22'),
      dueOn(cheque('531', '99', 1n), '2027-01-22'),
      dueOn(cheque('10', '5', 1n), '2027-02-21'),
      dueOn(cheque('9', '5', 1n), '2027-02-21'),
      dueOn(cheque('532', '700', 1n), '2026-11-22'),
    );

    const { items } = await sut.execute();

    expect(items.map((item) => item.reference)).toEqual([
      'chq-532-700',
      'chq-531-99',
      'chq-530-100',
      'chq-9-5',
      'chq-10-5',
    ]);
  });

  it('takes what is allocated and moved to credit off the unallocated', async () => {
    const { sut, accounts } = makeSut(RECEIVED);
    const account = accountUsing(RECEIVED);
    account.moveToCredit(2, RECEIVED.reference, RECEIVED, 1_000_000n, CONTEXT);
    accounts.holds(account);

    const { items } = await sut.execute();

    expect(items).toMatchObject([
      { amount: 8_000_000n, unallocated: 2_000_000n, flag: null },
    ]);
  });

  it('leaves out pending and set-aside cheques', async () => {
    const setAside = cheque('531', '594228', 7_000_000n);
    const pending = cheque('532', '594229', 6_000_000n);
    const { sut, salesDocuments, accounts } = makeSut();
    salesDocuments.receives(RECEIVED, setAside, pending);
    accounts.holds(accountSettingAside(setAside));

    const { items } = await sut.execute();

    expect(items.map((item) => item.reference)).toEqual([RECEIVED.reference]);
  });

  it('leaves out a cheque moved by Nosa to another customer until it is to sales there', async () => {
    const moved = { ...RECEIVED, customer: PANAHANDEH };
    const { sut, accounts } = makeSut(moved);

    const { items: pending } = await sut.execute();
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(PANAHANDEH.detailCode),
        moved.reference,
      ),
    );
    const { items: decided } = await sut.execute();

    expect(pending).toEqual([]);
    expect(decided).toMatchObject([
      { reference: moved.reference, customer: PANAHANDEH },
    ]);
  });

  it('flags a bounced one that paid something, then its awaiting collection', async () => {
    const { sut, accounts } = makeSut(bounced(RECEIVED));
    const account = accountUsing(RECEIVED);
    accounts.holds(account);

    const undecided = await sut.execute();
    account.awaitCheque(
      2,
      RECEIVED.reference,
      bounced(RECEIVED),
      'دلیل',
      CONTEXT,
    );
    accounts.holds(account);
    const awaiting = await sut.execute();

    expect(undecided.items).toMatchObject([
      { flag: 'bounced-cheque', unallocated: 0n },
    ]);
    expect(awaiting.items).toMatchObject([{ flag: 'bounced-cheque-awaiting' }]);
  });

  it('counts the mismatched lines instead of listing them, none that is pending or set aside', async () => {
    const setAside = mismatched('542', 9_000_000n);
    const { sut, salesDocuments, accounts } = makeSut();
    accounts.holds(accountSettingAside(setAside, 'rcp-540-1', 'rcp-541-1'));
    salesDocuments.receives(
      mismatched('540', 4_000_000n),
      mismatched('541', 3_000_000n),
      setAside,
      mismatched('543', 1_000_000n),
    );

    expect(await sut.execute()).toMatchObject({
      mismatchedLines: { count: 2, amount: 7_000_000n },
      items: [],
    });
  });

  it('leaves out what was received before the start, never what was due before it', async () => {
    const early = { date: day('2026-10-22') };
    const { sut } = makeSut(
      cheque('500', '1', 1n, early),
      deposit('501', 1n, { ...early, kind: 'cheque', chequeMismatch: true }),
      dueOn(RECEIVED, '2026-10-01'),
    );

    const list = await sut.execute();

    expect(list.items.map((item) => item.number)).toEqual(['594227']);
    expect(list.mismatchedLines.count).toBe(0);
  });

  it('reads the receipts and the accounts once each, and nothing else', async () => {
    const { sut, salesDocuments, accounts } = makeSut(
      RECEIVED,
      cheque('531', '594228', 1n, { customer: PANAHANDEH }),
    );
    const all = jest.spyOn(accounts, 'all');

    await sut.execute();

    expect(all).toHaveBeenCalledTimes(1);
    expect(salesDocuments).toMatchObject({
      receiptReads: 1,
      proformaReads: 0,
      invoiceReads: 0,
      unlinkedReads: 0,
      unlinkedReadsOfCustomer: 0,
      returnReads: 0,
      invoicesAsked: [],
    });
  });

  it('fails when the sales data cannot be read', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute()).rejects.toBeInstanceOf(SalesDataUnavailable);
  });
});
