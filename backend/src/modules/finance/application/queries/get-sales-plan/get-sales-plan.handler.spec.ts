import { activeSettlementsOf } from '@finance/application/queries/list-customer-accounts/list-customer-accounts.handler';
import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  prepaymentOf,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { planAmounts } from '@finance/domain/value/sales-plan';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { SalesPlan } from '../sales-plan.read-model';
import { GetSalesPlanHandler } from './get-sales-plan.handler';
import { GetSalesPlanQuery } from './get-sales-plan.query';

// The feature's example on the BRD's pro-forma 1405090801 (100,000,000),
// today 1405/10/10: a firm prepayment of 30,000,000 due 1405/09/15, invoice
// 10347 of 20,000,000 converted into 7,000,000 and 7,000,000, forecasts of
// 28,000,000 and 28,000,000 left; a deposit of 20,000,000 and two cheques.

const day = (iso: string) => CalendarDate.fromString(iso);
const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');
const INVOICE = linkedInvoice('10347', 20_000_000n);
const CUSTOMER = { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME };
const OTHER = { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' };
const CONTEXT = {
  by: { userId: 'u', name: 'یاشار' },
  at: APPROVED_AT,
  customerName: CUSTOMER_NAME,
};

const DEPOSIT = deposit('520', 20_000_000n);
const CHEQUES = [
  dueOn(cheque('530', '594227', 8_000_000n), '2027-01-22'),
  dueOn(cheque('530', '594228', 7_000_000n), '2027-02-21'),
];

function dueOn(receipt: typeof DEPOSIT, due: string): typeof DEPOSIT {
  return { ...receipt, cheque: { ...receipt.cheque!, dueDate: day(due) } };
}

function converted(): ProformaStatus {
  const record = approvedWithBrdTerms(APPROVED_AT);
  const proposal = record.proposeConversion(INVOICE, CONVERSION_PROFORMA);
  record.convertInvoice(3, INVOICE, 20_000_000n, proposal, null, {
    proforma: CONVERSION_PROFORMA,
    by: CONTEXT.by,
    at: APPROVED_AT,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: new Set<string>(),
  });
  record.releaseEvents();
  return record;
}

const RECEIPTS = [DEPOSIT, ...CHEQUES].map(({ reference }) => reference);

/** The deposit and both cheques allocated to sales. */
async function makeSut(record: ProformaStatus = converted()) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE);
  salesDocuments.receives(DEPOSIT, ...CHEQUES);
  const statuses = new InMemoryProformaStatusRepository();
  await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  accounts.holds(
    allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), ...RECEIPTS),
  );
  const agreements = new InMemoryInvoiceAgreementRepository();
  const sut = new GetSalesPlanHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    statuses,
    accounts,
    agreements,
    new FixedClock(new Date('2026-12-31T06:30:00.000Z')),
  );
  return { sut, salesDocuments, accounts, agreements, record };
}

/** By month from 1405/09/01 to 1405/12/29, for everyone unless said. */
function wholeStory(detailCode: string | null = null): GetSalesPlanQuery {
  return new GetSalesPlanQuery(
    'month',
    day('2026-11-22'),
    day('2027-03-20'),
    detailCode,
  );
}

const byDefault = new GetSalesPlanQuery('month', null, null, null);

const listed = (plan: SalesPlan) =>
  plan.decisions.map((each) => [
    each.kind,
    each.customer?.detailCode ?? null,
    each.amount,
  ]);

const figures = (plan: SalesPlan) =>
  plan.rows.map((row) => [
    row.from.asString(),
    row.received,
    row.cheques,
    row.firm,
    row.forecast,
    row.unallocated,
  ]);

const ofProforma = (plan: SalesPlan) =>
  plan.entries.filter((each) => each.proformaReference !== null);

const ofInvoices = (plan: SalesPlan) =>
  [...plan.entries, ...plan.decisions]
    .filter((each) => each.invoiceReference !== null)
    .map((each) => [each.title, each.amount]);

describe('GetSalesPlanHandler', () => {
  it('shows the plan of an approved pro-forma, a deposit and two cheques', async () => {
    const { sut } = await makeSut();

    const plan = await sut.execute(wholeStory());

    expect(figures(plan)).toEqual([
      ['2026-11-22', 20_000_000n, 0n, 0n, 0n, 20_000_000n],
      ['2026-12-22', 0n, 0n, 0n, 0n, 0n],
      ['2027-01-21', 0n, 8_000_000n, 7_000_000n, 28_000_000n, 8_000_000n],
      ['2027-02-20', 0n, 7_000_000n, 7_000_000n, 28_000_000n, 7_000_000n],
    ]);
    expect(plan.totals).toEqual({
      received: 20_000_000n,
      cheques: 15_000_000n,
      firm: 14_000_000n,
      forecast: 56_000_000n,
      unallocated: 35_000_000n,
    });
    expect(
      plan.entries.map((each) => [
        each.date.asString(),
        each.column,
        each.title,
      ]),
    ).toEqual([
      ['2026-12-15', 'received', 'واریز به ملی 6007'],
      ['2027-01-22', 'cheques', 'چک 594227'],
      ['2027-01-22', 'firm', 'قسط 1 فاکتور 10347 · 1405090801'],
      ['2027-01-25', 'forecast', 'قسط 1 · 1405090801'],
      ['2027-02-21', 'cheques', 'چک 594228'],
      ['2027-02-21', 'firm', 'قسط 2 فاکتور 10347 · 1405090801'],
      ['2027-02-24', 'forecast', 'قسط 2 · 1405090801'],
    ]);
    for (const row of plan.rows) {
      const own = plan.entries.filter(
        ({ date }) => !date.isBefore(row.from) && !date.isAfter(row.to),
      );
      expect(row).toEqual({ from: row.from, to: row.to, ...planAmounts(own) });
    }
    expect(plan.decisions).toEqual([
      {
        kind: 'overdue-firm',
        dueDate: day('2026-12-06'),
        amount: 30_000_000n,
        customer: CUSTOMER,
        title: 'پیش‌پرداخت · 1405090801',
        proformaReference: 'ref-1',
        invoiceReference: null,
      },
    ]);
  });

  it('runs from this month to the last amount’s by default', async () => {
    const { sut } = await makeSut();

    const plan = await sut.execute(byDefault);

    expect(plan.rows).toHaveLength(3);
    expect([
      plan.by,
      plan.from.asString(),
      plan.to.asString(),
      plan.dataUntil?.asString(),
    ]).toEqual(['month', '2026-12-22', '2027-03-20', '2027-02-24']);
  });

  it('never counts money twice when it is allocated, moved to credit and spent', async () => {
    const { sut, accounts, record } = await makeSut();
    const before = await sut.execute(wholeStory());
    const prepayment = prepaymentOf(record);
    const account = accountSettling(
      prepayment,
      13_000_000n,
      APPROVED_AT,
      CUSTOMER_CODE,
      PROFORMA_SOURCE,
      DEPOSIT,
    );
    allocatedToSales(account, ...RECEIPTS.slice(1));
    account.moveToCredit(4, DEPOSIT.reference, DEPOSIT, 7_000_000n, CONTEXT);
    account.spendCredit(
      5,
      [
        {
          target: {
            found: 'obligation',
            obligation: {
              source: { document: 'proforma', reference: 'ref-1' },
              documentNumber: '1405090801',
              obligationId: prepayment.id.asString(),
              title: prepayment.termTitle,
              kind: 'firm',
              active: true,
              amount: prepayment.amount,
              customerDetailCode: CUSTOMER_CODE,
              settled: SettledObligations.underLock(
                activeSettlementsOf(account),
              ),
            },
          },
          amount: 2_000_000n,
        },
      ],
      CONTEXT,
    );
    account.releaseEvents();
    accounts.holds(account);

    const after = await sut.execute(wholeStory());

    expect(after.totals).toEqual({
      ...before.totals,
      unallocated: 15_000_000n,
    });
    expect(after.waiting).toEqual({
      unallocated: 15_000_000n,
      credit: 5_000_000n,
    });
    expect(listed(after)).toEqual([
      ['overdue-firm', CUSTOMER_CODE, 15_000_000n],
    ]);
  });

  it('counts a receipt moved to another customer once: a mismatch where it was used, and a receipt there only once it is to sales there', async () => {
    const { sut, salesDocuments, accounts, record } = await makeSut();
    accounts.holds(
      accountSettling(
        prepaymentOf(record),
        13_000_000n,
        APPROVED_AT,
        CUSTOMER_CODE,
        PROFORMA_SOURCE,
        DEPOSIT,
      ),
    );
    salesDocuments.receives({ ...DEPOSIT, customer: OTHER });

    const pending = await sut.execute(wholeStory());
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(OTHER.detailCode),
        DEPOSIT.reference,
      ),
    );
    const plan = await sut.execute(wholeStory());

    expect(pending.totals.received).toBe(0n);
    expect(pending.waiting.unallocated).toBe(0n);
    expect(listed(pending)).toEqual(listed(plan));
    expect(
      plan.entries
        .filter((each) => each.column === 'received')
        .map((each) => [each.customer, each.amount, each.unallocated]),
    ).toEqual([[OTHER, 20_000_000n, 20_000_000n]]);
    expect(listed(plan)).toEqual([
      ['overdue-firm', CUSTOMER_CODE, 17_000_000n],
      ['receipt-mismatch', CUSTOMER_CODE, 13_000_000n],
    ]);
  });

  it('counts no pending receipt, waiting included', async () => {
    const { sut, accounts } = await makeSut();
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(CUSTOMER_CODE),
        DEPOSIT.reference,
      ),
    );

    const plan = await sut.execute(wholeStory());

    expect(plan.totals).toMatchObject({
      received: 20_000_000n,
      cheques: 0n,
      unallocated: 20_000_000n,
    });
    expect(plan.waiting.unallocated).toBe(20_000_000n);
  });

  it('counts a receipt set aside nowhere, waiting included', async () => {
    const { sut, accounts } = await makeSut();
    const account = allocatedToSales(
      CustomerAccount.opened(CUSTOMER_CODE),
      ...RECEIPTS,
    );
    account.setAsideReceipt(
      3,
      DEPOSIT.reference,
      DEPOSIT,
      'بابت خرید مس',
      CONTEXT,
    );
    account.releaseEvents();
    accounts.holds(account);

    const plan = await sut.execute(wholeStory());

    expect(plan.totals.received).toBe(0n);
    expect(plan.waiting.unallocated).toBe(15_000_000n);
    expect(listed(plan)).toEqual([
      ['overdue-firm', CUSTOMER_CODE, 30_000_000n],
    ]);
  });

  it('lists a bounced cheque that paid something, by whether it awaits collection', async () => {
    const { sut, salesDocuments, accounts, record } = await makeSut();
    const [received] = CHEQUES;
    const account = accountSettling(
      prepaymentOf(record),
      6_000_000n,
      APPROVED_AT,
      CUSTOMER_CODE,
      PROFORMA_SOURCE,
      received,
    );
    accounts.holds(account);
    salesDocuments.receives(bounced(received));

    const undecided = await sut.execute(wholeStory());
    account.awaitCheque(
      2,
      received.reference,
      bounced(received),
      'دلیل',
      CONTEXT,
    );
    account.releaseEvents();
    accounts.holds(account);
    const awaiting = await sut.execute(wholeStory());

    expect(undecided.totals.cheques).toBe(0n);
    expect(undecided.waiting.unallocated).toBe(0n);
    expect(listed(undecided)[1]).toEqual([
      'bounced-cheque',
      CUSTOMER_CODE,
      8_000_000n,
    ]);
    expect(listed(awaiting)[1]).toEqual([
      'bounced-cheque-awaiting',
      CUSTOMER_CODE,
      8_000_000n,
    ]);
  });

  describe('lists a pro-forma out of step with the sales data whole', () => {
    it('whose amount changed in the sales data', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.answers({
        ...CONVERSION_PROFORMA,
        finalAmount: 110_000_000n,
      });

      const plan = await sut.execute(wholeStory());

      expect(listed(plan)).toEqual([
        ['proforma-mismatch', CUSTOMER_CODE, 100_000_000n],
      ]);
      expect(ofProforma(plan)).toEqual([]);
    });

    it('whose converted invoice is no longer linked', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.links();

      const plan = await sut.execute(wholeStory());

      expect(listed(plan)).toEqual([
        ['proforma-mismatch', CUSTOMER_CODE, 100_000_000n],
      ]);
      expect(ofProforma(plan)).toEqual([]);
    });

    it('settled from another customer’s account', async () => {
      const { sut, salesDocuments, accounts, record } = await makeSut();
      const paid = { ...DEPOSIT, customer: OTHER };
      salesDocuments.receives(paid);
      accounts.holds(
        accountSettling(
          prepaymentOf(record),
          13_000_000n,
          APPROVED_AT,
          OTHER.detailCode,
          PROFORMA_SOURCE,
          paid,
        ),
      );

      const plan = await sut.execute(wholeStory());

      expect(listed(plan)).toEqual([
        ['proforma-mismatch', CUSTOMER_CODE, 87_000_000n],
      ]);
      expect(ofProforma(plan)).toEqual([]);
    });
  });

  it('keeps the plan of a pro-forma whose new invoice waits to be converted', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.links(INVOICE, linkedInvoice('10801', 20_000_000n));

    const plan = await sut.execute(wholeStory());

    expect(plan.totals.firm).toBe(14_000_000n);
  });

  it('lists the obligations of a pro-forma the sales data dropped', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.answers();

    const plan = await sut.execute(wholeStory());

    expect(plan.decisions).toEqual([
      {
        kind: 'proforma-missing',
        dueDate: null,
        amount: 100_000_000n,
        customer: null,
        title: 'پیش‌فاکتور ref-1',
        proformaReference: null,
        invoiceReference: null,
      },
    ]);
  });

  it('lists an approved pro-forma without terms at its final amount, not one awaiting', async () => {
    const other = {
      ...CONVERSION_PROFORMA,
      reference: 'ref-2',
      number: '1405091401',
      finalAmount: 50_000_000n,
    };
    const record = ProformaStatus.untouched('ref-2');
    record.approve('awaiting', day('2026-12-03'), {
      proforma: other,
      by: CONTEXT.by,
      at: APPROVED_AT,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    });
    record.releaseEvents();
    const { sut, salesDocuments } = await makeSut(record);
    salesDocuments.answers(CONVERSION_PROFORMA, other);

    const plan = await sut.execute(wholeStory());

    expect(plan.decisions.map((each) => [each.title, each.amount])).toEqual([
      ['پیش‌فاکتور 1405091401', 50_000_000n],
    ]);
  });

  it('ignores receipts, pro-formas and invoices from before the start date', async () => {
    const { sut, salesDocuments } = await makeSut();
    const before = day('2026-10-22');
    salesDocuments.answers({ ...CONVERSION_PROFORMA, date: before });
    salesDocuments.receives({ ...DEPOSIT, date: before });
    salesDocuments.leavesUnlinked({
      reference: 'inv-1',
      number: '1',
      date: before,
      customer: null,
      amount: 1n,
      totalAmount: 1n,
    });

    const plan = await sut.execute(wholeStory());

    expect(plan.entries).toEqual([]);
    expect(plan.decisions.map((each) => each.kind)).toEqual([
      'proforma-missing',
    ]);
    expect(plan.invoicesWithoutTerms).toEqual({ count: 0, amount: 0n });
  });

  describe('one customer', () => {
    const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };
    const OPENING_ONLY = '02/9/900';

    async function withThreeCustomers() {
      const made = await makeSut();
      made.salesDocuments.receives(
        DEPOSIT,
        ...CHEQUES,
        deposit('550', 5_000_000n, { customer: PANAHANDEH }),
      );
      made.salesDocuments.leavesUnlinked(
        {
          reference: 'inv-10800',
          number: '10800',
          date: day('2026-12-24'),
          customer: PANAHANDEH,
          amount: 50_000_000n,
          totalAmount: 50_000_000n,
        },
        {
          reference: 'inv-10801',
          number: '10801',
          date: day('2026-12-25'),
          customer: OTHER,
          amount: 10_000_000n,
          totalAmount: 10_000_000n,
        },
      );
      const account = CustomerAccount.opened(OPENING_ONLY);
      account.setOpeningCredit(0, 3_000_000n, 'مانده', {
        ...CONTEXT,
        customerName: null,
      });
      account.releaseEvents();
      made.accounts.holds(account);
      made.accounts.holds(CustomerAccount.opened('02/9/901'));
      made.accounts.holds(
        allocatedToSales(
          CustomerAccount.opened(PANAHANDEH.detailCode),
          'rcp-550-1',
        ),
      );
      return made;
    }

    // Everyone with anything in the plan, by name; the unnamed one last.
    const CHOICES = [
      CUSTOMER,
      OTHER,
      PANAHANDEH,
      { detailCode: OPENING_ONLY, name: null },
    ];

    it('narrows everything but the customers to it', async () => {
      const { sut } = await withThreeCustomers();

      const plan = await sut.execute(wholeStory(PANAHANDEH.detailCode));

      expect(plan.totals).toEqual({
        received: 5_000_000n,
        cheques: 0n,
        firm: 0n,
        forecast: 0n,
        unallocated: 5_000_000n,
      });
      expect(plan.dataUntil?.asString()).toBe('2026-12-15');
      expect(plan.decisions).toEqual([]);
      expect(plan.waiting).toEqual({ unallocated: 5_000_000n, credit: 0n });
      expect(plan.invoicesWithoutTerms).toEqual({
        count: 1,
        amount: 50_000_000n,
      });
      expect(plan.customers).toEqual(CHOICES);
    });

    it('counts everyone when none is asked', async () => {
      const { sut } = await withThreeCustomers();

      const plan = await sut.execute(wholeStory());

      expect(plan.totals.received).toBe(25_000_000n);
      expect(plan.waiting.credit).toBe(3_000_000n);
      expect(plan.invoicesWithoutTerms).toEqual({
        count: 2,
        amount: 60_000_000n,
      });
      expect(plan.customers).toEqual(CHOICES);
    });

    it('is an empty plan for a code nobody has', async () => {
      const { sut } = await withThreeCustomers();

      const plan = await sut.execute(
        new GetSalesPlanQuery('month', null, null, '99/9/999'),
      );

      expect(figures(plan)).toEqual([['2026-12-22', 0n, 0n, 0n, 0n, 0n]]);
      expect(plan.dataUntil).toBeNull();
      expect(plan.entries).toEqual([]);
      expect(plan.decisions).toEqual([]);
      expect(plan.customers).toEqual(CHOICES);
    });
  });

  it('keeps entries to the range, and decisions, waiting and invoices whole', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.leavesUnlinked({
      reference: 'inv-10800',
      number: '10800',
      date: day('2026-12-24'),
      customer: null,
      amount: 50_000_000n,
      totalAmount: 50_000_000n,
    });

    const plan = await sut.execute(
      new GetSalesPlanQuery('day', day('2027-01-22'), day('2027-01-25'), null),
    );

    expect(plan.rows).toHaveLength(4);
    expect(plan.entries.map((each) => each.amount)).toEqual([
      8_000_000n,
      7_000_000n,
      28_000_000n,
    ]);
    expect(plan.totals).toEqual(planAmounts(plan.entries));
    expect(listed(plan)).toEqual([
      ['overdue-firm', CUSTOMER_CODE, 30_000_000n],
    ]);
    expect(plan.waiting.unallocated).toBe(35_000_000n);
    expect(plan.invoicesWithoutTerms.count).toBe(1);
    expect(plan.dataUntil?.asString()).toBe('2027-02-24');
  });

  it('stops at 120 months for a cheque due in 1505, and says how far the data goes', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.receives(
      dueOn(cheque('530', '594227', 8_000_000n), '2126-12-31'),
    );

    const plan = await sut.execute(byDefault);

    expect(plan.rows).toHaveLength(120);
    expect(plan.dataUntil?.asString()).toBe('2126-12-31');
    expect(plan.totals.cheques).toBe(0n);
  });

  it('reads each source once', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.receives(DEPOSIT, { ...CHEQUES[0], customer: OTHER });
    const reads = (
      [
        'proformasSince',
        'invoicesLinkedSince',
        'receiptsSince',
        'invoicesWithoutProformaSince',
        'invoicesByReferences',
        'proformaByReference',
        'invoicesOfProforma',
        'receiptsOfCustomer',
        'receiptsByReferences',
      ] as const
    ).map((method) => jest.spyOn(salesDocuments, method));

    await sut.execute(wholeStory());

    expect(reads.map((read) => read.mock.calls.length)).toEqual([
      1, 1, 1, 1, 0, 0, 0, 0, 0,
    ]);
  });

  // Invoice 10800 of «پناهنده», 50,000,000 of 2026-12-24: 20,000,000 due that
  // day and 30,000,000 on 2027-02-22.
  describe('invoices with terms of their own', () => {
    const INVOICE_10801 = {
      ...INVOICE_10800,
      reference: 'inv-10801',
      number: '10801',
      customer: OTHER,
      amount: 10_000_000n,
      totalAmount: 10_000_000n,
    };

    it('count their obligations, and leave the invoices without terms once they have some', async () => {
      const { sut, salesDocuments, agreements } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800, INVOICE_10801);
      const before = await sut.execute(wholeStory());
      agreements.holds(invoiceWithTerms());

      const after = await sut.execute(wholeStory());

      expect(before.invoicesWithoutTerms).toEqual({
        count: 2,
        amount: 60_000_000n,
      });
      expect(after.invoicesWithoutTerms).toEqual({
        count: 1,
        amount: 10_000_000n,
      });
      expect(after.totals.firm).toBe(before.totals.firm + 30_000_000n);
      expect(ofInvoices(after)).toEqual([
        ['قسط 2 · فاکتور 10800', 30_000_000n],
        ['قسط 1 · فاکتور 10800', 20_000_000n],
      ]);
    });

    it('are without terms again once those are removed', async () => {
      const { sut, salesDocuments, agreements } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);
      agreements.holds(invoiceWithTermsRemoved());

      const plan = await sut.execute(wholeStory());

      expect(ofInvoices(plan)).toEqual([]);
      expect(plan.invoicesWithoutTerms.count).toBe(1);
    });

    it('narrow to the customer asked: only its invoices, none without terms once all have some', async () => {
      const { sut, salesDocuments, agreements } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800, INVOICE_10801);
      agreements.holds(invoiceWithTerms());

      const own = await sut.execute(wholeStory(INVOICE_CUSTOMER.detailCode));
      const others = await sut.execute(wholeStory(OTHER.detailCode));

      expect(own.entries.map((each) => each.invoiceReference)).toEqual([
        'inv-10800',
      ]);
      expect(own.decisions.map((each) => each.invoiceReference)).toEqual([
        'inv-10800',
      ]);
      expect(own.invoicesWithoutTerms).toEqual({ count: 0, amount: 0n });
      expect(ofInvoices(others)).toEqual([]);
      expect(others.invoicesWithoutTerms).toEqual({
        count: 1,
        amount: 10_000_000n,
      });
      expect(own.customers).toEqual([CUSTOMER, OTHER, INVOICE_CUSTOMER]);
    });

    it('count what was paid off them, and leave the plan whole when paid from another account', async () => {
      const { sut, salesDocuments, agreements, accounts } = await makeSut();
      const agreement = invoiceWithTerms();
      agreements.holds(agreement);
      salesDocuments.leavesUnlinked(INVOICE_10800);
      const paidBy = (detailCode: string) =>
        accountSettling(
          agreement.obligations()[0],
          5_000_000n,
          APPROVED_AT,
          detailCode,
          INVOICE_10800_SOURCE,
          DEPOSIT,
        );
      accounts.holds(paidBy(INVOICE_CUSTOMER.detailCode));
      const paid = await sut.execute(wholeStory());
      accounts.holds(CustomerAccount.opened(INVOICE_CUSTOMER.detailCode));
      accounts.holds(paidBy(CUSTOMER_CODE));

      const mismatched = await sut.execute(wholeStory());

      expect(ofInvoices(paid)).toEqual([
        ['قسط 2 · فاکتور 10800', 30_000_000n],
        ['قسط 1 · فاکتور 10800', 15_000_000n],
      ]);
      expect(ofInvoices(mismatched)).toEqual([['فاکتور 10800', 45_000_000n]]);
    });

    it.each([
      ['gone from the sales data', [], 'فاکتور inv-10800'],
      [
        'from before the start date now',
        [{ ...INVOICE_10800, date: day('2026-10-22') }],
        'فاکتور inv-10800',
      ],
      [
        'wholly linked since',
        [{ ...INVOICE_10800, amount: 0n }],
        'فاکتور 10800',
      ],
    ])('are one decision when %s, read once', async (_, held, title) => {
      const { sut, salesDocuments, agreements } = await makeSut();
      agreements.holds(invoiceWithTerms());
      salesDocuments.leavesUnlinked(INVOICE_10801);
      salesDocuments.holdsInvoices(...held);

      const plan = await sut.execute(wholeStory());

      expect(ofInvoices(plan)).toEqual([[title, 50_000_000n]]);
      expect(plan.decisions.at(-1)?.kind).toBe('sales-invoice-mismatch');
      expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
    });

    it('are not asked for again when the unlinked read answered them', async () => {
      const { sut, salesDocuments, agreements } = await makeSut();
      agreements.holds(invoiceWithTerms());
      salesDocuments.leavesUnlinked(INVOICE_10800);

      await sut.execute(wholeStory());

      expect(salesDocuments.invoicesAsked).toEqual([]);
    });
  });

  it('is unavailable while the sales data is', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute(byDefault)).rejects.toBeInstanceOf(
      SalesDataUnavailable,
    );
  });
});
