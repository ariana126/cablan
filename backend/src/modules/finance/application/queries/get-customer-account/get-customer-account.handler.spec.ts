import { CustomerAccountNotFound } from '@finance/application/exceptions';
import {
  accountSettling,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import { GetCustomerAccountHandler } from './get-customer-account.handler';
import { GetCustomerAccountQuery } from './get-customer-account.query';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');
const LATER = new Date('2026-12-16T06:30:00.000Z');
const YASHAR = { userId: 'u', name: 'یاشار' };

async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const record = approvedWithBrdTerms(APPROVED_AT);
  await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  const sut = new GetCustomerAccountHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    accounts,
    accounts,
    statuses,
  );
  return {
    sut,
    salesDocuments,
    accounts,
    record,
    prepayment: prepaymentOf(record),
  };
}

const read = (code = CUSTOMER_CODE) => new GetCustomerAccountQuery(code);

async function settledSut() {
  const made = await makeSut();
  made.salesDocuments.receives(
    deposit('520', 30_000_000n),
    deposit('513', 4_305_000n, {
      date: CalendarDate.fromString('2026-12-10'),
    }),
    cheque('520', '771', 5_000_000n),
    deposit('530', 1_000_000n, {
      date: CalendarDate.fromString('2026-12-15'),
    }),
  );
  const account = accountSettling(made.prepayment, 13_000_000n, APPROVED_AT);
  account.moveToCredit(
    1,
    'rcp-520-1',
    deposit('520', 30_000_000n),
    2_000_000n,
    {
      by: YASHAR,
      at: LATER,
      customerName: null,
    },
  );
  account.setAside(2, 'rcp-513-1', deposit('513', 4_305_000n), 'تعدیل مس', {
    by: YASHAR,
    at: LATER,
    customerName: null,
  });
  account.releaseEvents();
  made.accounts.holds(account);
  return { ...made, account };
}

describe('GetCustomerAccountHandler', () => {
  it('refuses a detail code finance does not know', async () => {
    const { sut } = await makeSut();

    await expect(sut.execute(read('09/9/999'))).rejects.toThrow(
      CustomerAccountNotFound,
    );
  });

  it('reads an account with a record alone, named by nothing', async () => {
    const { sut, accounts } = await makeSut();
    accounts.holds(CustomerAccount.opened('02/9/900'));

    const page = await sut.execute(read('02/9/900'));

    expect(page).toMatchObject({
      detailCode: '02/9/900',
      name: null,
      version: 0,
      receipts: [],
    });
  });

  it('reads a customer known by a pro-forma alone: version 0, its firm obligations owed whole', async () => {
    const { sut, prepayment } = await makeSut();

    const page = await sut.execute(read());

    expect(page).toEqual({
      detailCode: CUSTOMER_CODE,
      name: CUSTOMER_NAME,
      version: 0,
      openingCredit: 0n,
      creditBalance: 0n,
      unallocated: 0n,
      firmOutstanding: prepayment.amount,
      flags: [],
      receipts: [],
      obligations: [
        {
          proformaReference: 'ref-1',
          proformaNumber: '1405090801',
          obligationId: prepayment.id.asString(),
          title: 'پیش‌پرداخت',
          amount: prepayment.amount,
          dueDate: prepayment.dueDate,
          methods: prepayment.methods,
          settled: 0n,
          stillOwed: prepayment.amount,
        },
      ],
      settlements: [],
      history: [],
    });
  });

  describe('with receipts and settlements', () => {
    it('reads the totals, and the receipts by date, voucher (highest first) and cheque number', async () => {
      const { sut, prepayment } = await settledSut();

      const page = await sut.execute(read());

      expect(page.version).toBe(3);
      expect(page.creditBalance).toBe(2_000_000n);
      expect(page.unallocated).toBe(15_000_000n + 5_000_000n + 1_000_000n);
      expect(page.firmOutstanding).toBe(prepayment.amount - 13_000_000n);
      expect(page.flags).toEqual(['unallocated-receipt']);
      expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
        'rcp-530-1',
        'rcp-520-1',
        'chq-520-771',
        'rcp-513-1',
      ]);
    });

    it('reads what each receipt is used for and what may be done with it', async () => {
      const { sut } = await settledSut();

      const page = await sut.execute(read());
      const byReference = new Map(
        page.receipts.map((receipt) => [receipt.reference, receipt]),
      );

      expect(byReference.get('rcp-520-1')).toEqual({
        reference: 'rcp-520-1',
        kind: 'cash',
        inNosa: true,
        date: CalendarDate.fromString('2026-12-15'),
        voucherNumber: '520',
        description: 'واریز به ملی 6007',
        cheque: null,
        amount: 30_000_000n,
        allocated: 13_000_000n,
        toCredit: 2_000_000n,
        unallocated: 15_000_000n,
        setAside: null,
        flags: [],
        canAllocate: true,
        canMoveToCredit: true,
        canSetAside: false,
        canBringBack: false,
      });
      expect(byReference.get('rcp-513-1')).toMatchObject({
        unallocated: 0n,
        setAside: { by: 'یاشار', at: LATER, reason: 'تعدیل مس' },
        canAllocate: false,
        canMoveToCredit: false,
        canSetAside: false,
        canBringBack: true,
      });
      expect(byReference.get('rcp-530-1')).toMatchObject({
        canAllocate: true,
        canSetAside: true,
        canBringBack: false,
      });
    });

    it('reads the obligations with what is settled, and the settlements and history newest first', async () => {
      const { sut, prepayment } = await settledSut();

      const page = await sut.execute(read());

      expect(page.obligations[0]).toMatchObject({
        obligationId: prepayment.id.asString(),
        settled: 13_000_000n,
        stillOwed: prepayment.amount - 13_000_000n,
      });
      const receipt520 = {
        reference: 'rcp-520-1',
        label: 'دریافت سند 520',
        description: 'واریز به ملی 6007',
        inNosa: true,
      };
      const prepaymentRef = {
        proformaReference: 'ref-1',
        proformaNumber: '1405090801',
        obligationId: prepayment.id.asString(),
        title: 'پیش‌پرداخت',
      };
      expect(page.settlements.map(({ id: _id, ...rest }) => rest)).toEqual([
        {
          kind: 'credit-move',
          amount: 2_000_000n,
          at: LATER,
          by: 'یاشار',
          receipt: receipt520,
          obligation: null,
        },
        {
          kind: 'allocation',
          amount: 13_000_000n,
          at: APPROVED_AT,
          by: 'یاشار',
          receipt: receipt520,
          obligation: prepaymentRef,
        },
      ]);
      expect(page.history.map((entry) => entry.action)).toEqual([
        'set-aside',
        'move-to-credit',
        'allocate',
      ]);
      expect(page.history[0]).toEqual({
        action: 'set-aside',
        by: 'یاشار',
        at: LATER,
        reason: 'تعدیل مس',
        amount: null,
        receipt: {
          reference: 'rcp-513-1',
          label: 'دریافت سند 513',
          description: 'واریز به ملی 6007',
          inNosa: true,
        },
        obligation: null,
      });
    });
  });

  it('lists a used receipt the sales data no longer holds last, flagged, nothing to be done but undo', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(deposit('530', 1_000_000n));
    accounts.holds(accountSettling(prepayment, 13_000_000n, APPROVED_AT));

    const page = await sut.execute(read());

    expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
      'rcp-530-1',
      'rcp-520-1',
    ]);
    expect(page.receipts[1]).toEqual({
      reference: 'rcp-520-1',
      kind: null,
      inNosa: false,
      date: null,
      voucherNumber: null,
      description: null,
      cheque: null,
      amount: null,
      allocated: 13_000_000n,
      toCredit: 0n,
      unallocated: 0n,
      setAside: null,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canSetAside: false,
      canBringBack: false,
    });
    expect(page.flags).toEqual(['unallocated-receipt', 'receipt-mismatch']);
  });

  it('shows a used receipt moved to another customer with its live data, flagged and closed to new use', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      }),
    );
    accounts.holds(accountSettling(prepayment, 13_000_000n, APPROVED_AT));

    const page = await sut.execute(read());
    const [receipt] = page.receipts;

    expect(receipt).toMatchObject({
      reference: 'rcp-520-1',
      inNosa: true,
      amount: 30_000_000n,
      unallocated: 0n,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canSetAside: false,
    });
  });

  it('lists an obligation this account settled on a pro-forma now another customer’s, flagging both accounts', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      }),
    );
    accounts.holds(
      accountSettling(prepayment, 13_000_000n, APPROVED_AT, '02/5/620'),
    );

    const settling = await sut.execute(read('02/5/620'));
    const owner = await sut.execute(read());

    expect(
      settling.obligations.map((each) => [each.obligationId, each.settled]),
    ).toEqual([[prepayment.id.asString(), 13_000_000n]]);
    expect(settling.firmOutstanding).toBe(0n);
    expect(settling.flags).toContain('customer-mismatch');
    expect(owner.flags).toContain('customer-mismatch');
    expect(owner.obligations[0].stillOwed).toBe(
      prepayment.amount - 13_000_000n,
    );
  });
});
