import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  owingFromBefore,
  prepaymentOf,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import { ListCustomerAccountsHandler } from './list-customer-accounts.handler';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');

async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const record = approvedWithBrdTerms(APPROVED_AT);
  await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  const sut = new ListCustomerAccountsHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    accounts,
    statuses,
    agreements,
  );
  return { sut, salesDocuments, accounts, agreements, record };
}

/** What the customer owes before anything is settled. */
async function firmOutstandingUnsettled(): Promise<bigint> {
  const { sut } = await makeSut();
  const [item] = await sut.execute();
  return item.firmOutstanding;
}

describe('ListCustomerAccountsHandler', () => {
  it('lists a customer known by a pro-forma alone, owing every active firm obligation whole', async () => {
    const { sut, record } = await makeSut();
    const firm = record
      .obligations()
      .filter((each) => each.isActive() && each.kind === 'firm')
      .reduce((total, each) => total + each.amount, 0n);

    expect(await sut.execute()).toEqual([
      {
        detailCode: CUSTOMER_CODE,
        name: CUSTOMER_NAME,
        unallocated: 0n,
        creditBalance: 0n,
        firmOutstanding: firm,
        flags: [],
      },
    ]);
    expect(firm).toBeGreaterThan(0n);
  });

  it('counts what is allocated, moved to credit and left of each receipt, set-aside ones not', async () => {
    const { sut, salesDocuments, accounts, record } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n),
      deposit('513', 4_305_000n),
    );
    const account = accountSettling(
      prepaymentOf(record),
      13_000_000n,
      APPROVED_AT,
    );
    const ctx = {
      by: { userId: 'u', name: 'یاشار' },
      at: APPROVED_AT,
      customerName: null,
    };
    account.moveToCredit(
      2,
      'rcp-520-1',
      deposit('520', 30_000_000n),
      2_000_000n,
      ctx,
    );
    account.setAsideReceipt(
      3,
      'rcp-513-1',
      deposit('513', 4_305_000n),
      'تعدیل مس',
      ctx,
    );
    account.releaseEvents();
    accounts.holds(account);
    const firmBefore = await firmOutstandingUnsettled();

    const [item] = await sut.execute();

    expect(item.unallocated).toBe(15_000_000n);
    expect(item.creditBalance).toBe(2_000_000n);
    expect(item.firmOutstanding).toBe(firmBefore - 13_000_000n);
    expect(item.flags).toEqual(['unallocated-receipt']);
  });

  it('lists every customer of a receipt to sales or an account sales acted on by detail code, each named as the sales data names it', async () => {
    const { sut, salesDocuments, accounts } = await makeSut();
    salesDocuments.receives(
      cheque('600', '771', 5_000_000n, {
        customer: { detailCode: '02/0/100', name: 'سیم‌گستر' },
        chequeMismatch: true,
      }),
    );
    accounts.holds(
      allocatedToSales(CustomerAccount.opened('02/0/100'), 'chq-600-771'),
    );
    const credited = CustomerAccount.opened('02/9/900');
    credited.setOpeningCredit(0, 1000n, 'مانده', {
      by: { userId: 'u', name: 'یاشار' },
      at: APPROVED_AT,
      customerName: null,
    });
    credited.releaseEvents();
    accounts.holds(credited);

    const items = await sut.execute();

    expect(
      items.map((item) => [item.detailCode, item.name, item.flags]),
    ).toEqual([
      ['02/0/100', 'سیم‌گستر', ['unallocated-receipt', 'cheque-mismatch']],
      [CUSTOMER_CODE, CUSTOMER_NAME, []],
      ['02/9/900', null, []],
    ]);
  });

  describe('a customer whose receipts are not to sales', () => {
    const SIMGOSTAR = { detailCode: '02/0/100', name: 'سیم‌گستر' };
    const RECEIPT = deposit('600', 5_000_000n, { customer: SIMGOSTAR });
    const CONTEXT = {
      by: { userId: 'user-9', name: 'محمد' },
      at: APPROVED_AT,
      customerName: SIMGOSTAR.name,
    };

    it('leaves out a customer whose only receipt is pending', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.receives(RECEIPT);

      const items = await sut.execute();

      expect(items.map((item) => item.detailCode)).toEqual([CUSTOMER_CODE]);
    });

    it('leaves out a customer whose only receipt is set aside, though it has a record', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.receives(RECEIPT);
      const account = CustomerAccount.opened(SIMGOSTAR.detailCode);
      account.setAsideReceipt(
        0,
        RECEIPT.reference,
        RECEIPT,
        'تعدیل مس',
        CONTEXT,
      );
      account.releaseEvents();
      accounts.holds(account);

      const items = await sut.execute();

      expect(items.map((item) => item.detailCode)).toEqual([CUSTOMER_CODE]);
    });

    it('counts and flags nothing of a pending receipt of a customer it lists', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.receives(
        deposit('520', 30_000_000n, { chequeMismatch: true }),
      );

      const [item] = await sut.execute();

      expect(item).toMatchObject({ unallocated: 0n, flags: [] });
    });

    it('takes a receipt moved by Nosa to another customer as pending there', async () => {
      const { sut, salesDocuments, accounts, record } = await makeSut();
      salesDocuments.receives(
        deposit('520', 13_000_000n, { customer: SIMGOSTAR }),
      );
      accounts.holds(
        accountSettling(prepaymentOf(record), 13_000_000n, APPROVED_AT),
      );

      const items = await sut.execute();

      expect(items.map((item) => [item.detailCode, item.flags])).toEqual([
        [CUSTOMER_CODE, ['receipt-mismatch']],
      ]);
    });
  });

  it('leaves out a receipt dated before the start date', async () => {
    const { sut, salesDocuments, accounts } = await makeSut();
    salesDocuments.receives(
      deposit('100', 1n, {
        customer: { detailCode: '02/0/100', name: 'سیم‌گستر' },
        date: CalendarDate.fromString('2026-10-22'),
      }),
    );
    accounts.holds(
      allocatedToSales(CustomerAccount.opened('02/0/100'), 'rcp-100-1'),
    );

    const items = await sut.execute();

    expect(items.map((item) => item.detailCode)).toEqual([CUSTOMER_CODE]);
  });

  it('flags a receipt mismatch when the sales data no longer holds a used receipt', async () => {
    const { sut, accounts, record } = await makeSut();
    accounts.holds(
      accountSettling(prepaymentOf(record), 13_000_000n, APPROVED_AT),
    );

    const [item] = await sut.execute();

    expect(item.flags).toEqual(['receipt-mismatch']);
  });

  it('flags a customer mismatch on both accounts when a pro-forma is settled from another one, counting its settlement for its customer', async () => {
    const { sut, accounts, record } = await makeSut();
    accounts.holds(
      accountSettling(
        prepaymentOf(record),
        13_000_000n,
        APPROVED_AT,
        '02/5/620',
      ),
    );
    const firmBefore = await firmOutstandingUnsettled();

    const items = await sut.execute();

    expect(
      items.map((item) => [
        item.detailCode,
        item.flags.includes('customer-mismatch'),
      ]),
    ).toEqual([
      [CUSTOMER_CODE, true],
      ['02/5/620', true],
    ]);
    expect(items[0].firmOutstanding).toBe(firmBefore - 13_000_000n);
    expect(items[1].firmOutstanding).toBe(0n);
  });

  it('counts nothing of a bounced cheque as unallocated, flagging it until it is decided on', async () => {
    const { sut, salesDocuments, accounts, record } = await makeSut();
    const received = cheque('530', '594227', 8_000_000n);
    salesDocuments.receives(bounced(received));
    const account = accountSettling(
      prepaymentOf(record),
      5_000_000n,
      APPROVED_AT,
      CUSTOMER_CODE,
      PROFORMA_SOURCE,
      received,
    );
    accounts.holds(account);

    const [undecided] = await sut.execute();
    account.awaitCheque(2, received.reference, bounced(received), 'دلیل', {
      by: { userId: 'u', name: 'یاشار' },
      at: APPROVED_AT,
      customerName: null,
    });
    account.releaseEvents();
    accounts.holds(account);
    const [awaiting] = await sut.execute();

    expect(undecided.unallocated).toBe(0n);
    expect(undecided.flags).toEqual(['bounced-cheque']);
    expect(awaiting.flags).toEqual(['bounced-cheque-awaiting']);
  });

  it('flags nothing on a bounced cheque nothing is used of, and counts none of it', async () => {
    const { sut, salesDocuments, accounts } = await makeSut();
    salesDocuments.receives(bounced(cheque('530', '594227', 8_000_000n)));
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'chq-530-594227'),
    );

    const [item] = await sut.execute();

    expect(item.unallocated).toBe(0n);
    expect(item.flags).toEqual([]);
  });

  it('lists a customer known only through an invoice with terms, owing its obligations', async () => {
    const { sut, salesDocuments, agreements } = await makeSut();
    agreements.holds(invoiceWithTerms());
    salesDocuments.holdsInvoices(INVOICE_10800);

    const items = await sut.execute();

    expect(items.find((item) => item.detailCode === '02/5/700')).toEqual({
      detailCode: '02/5/700',
      name: 'پناهنده',
      unallocated: 0n,
      creditBalance: 0n,
      firmOutstanding: 50_000_000n,
      flags: [],
    });
    expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
  });

  it('flags both accounts when a paid invoice changes customer', async () => {
    const { sut, salesDocuments, agreements, accounts } = await makeSut();
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    accounts.holds(
      accountSettling(
        agreement.obligations()[0],
        5_000_000n,
        APPROVED_AT,
        '02/9/900',
        INVOICE_10800_SOURCE,
      ),
    );
    salesDocuments.holdsInvoices(INVOICE_10800);

    const items = await sut.execute();

    const flagged = items
      .filter((item) => item.flags.includes('customer-mismatch'))
      .map((item) => item.detailCode);
    expect(flagged).toEqual(['02/5/700', '02/9/900']);
  });

  it('reads no invoice when none has terms', async () => {
    const { sut, salesDocuments, agreements } = await makeSut();
    agreements.holds(invoiceWithTermsRemoved());

    await sut.execute();

    expect(salesDocuments.invoicesAsked).toEqual([]);
  });

  describe('of a customer owing from before finance’s start', () => {
    const OLD = { detailCode: '02/9/900', name: 'سیم‌ساز' };
    const context = {
      by: { userId: 'u', name: 'یاشار' },
      at: APPROVED_AT,
      customerName: null,
    };

    /** Two opening obligations, 3,000,000 of the first paid from receipt 520. */
    function owing(): CustomerAccount {
      const account = owingFromBefore(
        allocatedToSales(CustomerAccount.opened(OLD.detailCode), 'rcp-520-1'),
        { amount: 4_000_000n, dueDate: '2027-01-05' },
        { amount: 6_000_000n, dueDate: '2027-02-05' },
      );
      const [first] = account.openingObligations();
      account.allocate(
        2,
        'rcp-520-1',
        deposit('520', 3_000_000n, { customer: OLD }),
        [
          {
            amount: 3_000_000n,
            target: {
              found: 'obligation',
              obligation: account.openingTarget(first.id)!,
            },
          },
        ],
        context,
      );
      account.releaseEvents();
      return account;
    }

    async function itemOf(account: CustomerAccount) {
      const made = await makeSut();
      made.salesDocuments.receives(
        deposit('520', 3_000_000n, { customer: OLD }),
      );
      made.accounts.holds(account);
      const items = await made.sut.execute();
      return items.find((item) => item.detailCode === OLD.detailCode);
    }

    it('counts what they still owe, and raises no flag for what paid them', async () => {
      expect(await itemOf(owing())).toMatchObject({
        firmOutstanding: 7_000_000n,
        flags: [],
      });
    });

    it('counts an undone one no longer, and still lists the customer', async () => {
      const account = owing();
      const [, second] = account.openingObligations();
      account.undoOpeningObligation(3, second.id, 'اشتباه', context);
      account.releaseEvents();

      expect(await itemOf(account)).toMatchObject({
        firmOutstanding: 1_000_000n,
        flags: [],
      });
    });
  });
});
