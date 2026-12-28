import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import { allocatedToSales } from '@finance/application/support/account-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { Clock, FINANCE_ROLES, Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { DynamicModule, Logger } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestingModule } from './testing/finance-testing.module';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';

// Area 6's route over HTTP (the plan's pinned contract), every record in
// memory: a cheque, an approved pro-forma without terms, an invoice without
// a pro-forma. Today is 1405/09/16 in Tehran: a sign-in's token carries the
// real time, so a fixed clock ahead of it would find it expired.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});
const NOW = new Date('2026-12-07T06:30:00.000Z');
const CUSTOMER = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };

const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

const term = (prepayment: boolean, amount: number | null, dueDays: number) => ({
  prepayment,
  amountKind: amount === null ? 'remainder' : 'fixed',
  amount,
  methods: ['cash'],
  dueBasis: 'after-approval',
  dueDate: null,
  dueDays,
  deliveryNumber: null,
});

describe('the sales plan over HTTP (area 6)', () => {
  let sut: SignedInTestApp;
  let accounts: InMemoryCustomerAccountRepository;

  beforeEach(async () => {
    const finance: DynamicModule = FinanceModule.register(TEST_STACK);
    const statuses = new InMemoryProformaStatusRepository();
    accounts = new InMemoryCustomerAccountRepository();
    const agreements = new InMemoryInvoiceAgreementRepository();
    sut = await signedInTestApp(
      [CqrsModule.forRoot(), finance, FinanceTestingModule.register(finance)],
      [
        { token: ProformaStatusRepository, useValue: statuses },
        { token: ProformaStatusReader, useValue: statuses },
        { token: ProformaObligationReader, useValue: statuses },
        { token: CustomerAccountRepository, useValue: accounts },
        { token: CustomerAccountReader, useValue: accounts },
        { token: ReturnDecisionReader, useValue: accounts },
        { token: ProformaLinkReader, useValue: statuses },
        { token: ObligationSettlements, useValue: accounts },
        { token: InvoiceAgreementRepository, useValue: agreements },
        { token: InvoiceAgreementReader, useValue: agreements },
        { token: InvoiceConversionReader, useValue: statuses },
        { token: Clock, useValue: new FixedClock(NOW) },
      ],
    );
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await sut.app.close();
  });

  async function seed(what: string, body: object) {
    await request(sut.app.getHttpServer())
      .post(`/api/testing/finance/${what}`)
      .send(body)
      .expect(204);
  }

  async function plan(query: object = {}, role = Role.SalesManager) {
    return request(sut.app.getHttpServer())
      .get('/api/finance/sales-plan')
      .query(query)
      .set('Authorization', await sut.bearerFor(role));
  }

  async function seedEverything() {
    await seed('proformas', {
      proformas: [
        {
          series: 20,
          number: '1405091401',
          date: '2026-12-05',
          validUntil: null,
          customer: CUSTOMER,
          finalAmount: 50_000_000,
        },
      ],
    });
    await request(sut.app.getHttpServer())
      .post('/api/finance/proformas/in-memory-1/approval')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send({ expectedStatus: 'awaiting', approvalDate: '2026-12-07' })
      .expect(204);
    await seed('receipts', {
      receipts: [
        {
          voucherNumber: '530',
          date: '2026-12-17',
          customer: CUSTOMER,
          description: 'دریافت چک',
          amount: 8_000_000,
        },
      ],
      cheques: [
        {
          voucherNumber: '530',
          number: '594227',
          bank: null,
          dueDate: '2027-01-19',
          detailCode: CUSTOMER.detailCode,
          amount: 8_000_000,
          moves: [{ to: 'passed-on', date: '2026-12-19' }],
        },
      ],
    });
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(CUSTOMER.detailCode),
        'chq-530-594227',
      ),
    );
    await seed('invoices', {
      invoices: [
        {
          number: '10800',
          date: '2026-12-24',
          totalAmount: 50_000_000,
          customer: PANAHANDEH,
          lines: [],
        },
        {
          number: '10801',
          date: '2026-12-24',
          totalAmount: 1_000_000,
          customer: null,
          lines: [],
        },
        {
          number: '10802',
          date: '2026-12-24',
          totalAmount: 2_000_000,
          lines: [],
        },
      ],
    });
  }

  it.each(FINANCE_ROLES)('answers the plan to the %s', async (role) => {
    await seedEverything();

    const response = await plan({}, role);

    expect(response.status).toBe(200);
    const none = {
      received: 0,
      cheques: 0,
      firm: 0,
      forecast: 0,
      unallocated: 0,
    };
    const cheque = { ...none, cheques: 8_000_000, unallocated: 8_000_000 };
    expect(response.body).toEqual({
      by: 'month',
      from: '2026-11-22',
      to: '2027-01-20',
      dataUntil: '2027-01-19',
      rows: [
        { from: '2026-11-22', to: '2026-12-21', ...none },
        { from: '2026-12-22', to: '2027-01-20', ...cheque },
      ],
      totals: cheque,
      entries: [
        {
          column: 'cheques',
          date: '2027-01-19',
          amount: 8_000_000,
          unallocated: 8_000_000,
          customer: CUSTOMER,
          title: 'چک 594227',
          chequeState: 'passed-on',
          proformaReference: null,
          invoiceReference: null,
        },
      ],
      decisions: [
        {
          kind: 'incomplete-terms',
          dueDate: null,
          amount: 50_000_000,
          customer: CUSTOMER,
          title: 'پیش‌فاکتور 1405091401',
          proformaReference: 'in-memory-1',
          invoiceReference: null,
        },
      ],
      waiting: { unallocated: 8_000_000, credit: 0 },
      invoicesWithoutTerms: { count: 3, amount: 53_000_000 },
      customers: [CUSTOMER, PANAHANDEH],
    });
  });

  it('answers one customer’s days in the range asked', async () => {
    await seedEverything();

    const response = await plan({
      by: 'day',
      from: '2027-01-22',
      to: '2027-01-23',
      detailCode: PANAHANDEH.detailCode,
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      by: 'day',
      from: '2027-01-22',
      to: '2027-01-23',
      dataUntil: null,
      rows: [{ from: '2027-01-22' }, { from: '2027-01-23' }],
      entries: [],
      decisions: [],
      invoicesWithoutTerms: { count: 1, amount: 50_000_000 },
    });
  });

  it('shows the obligations of an invoice with terms of its own, linked to it', async () => {
    await seedEverything();
    await request(sut.app.getHttpServer())
      .put('/api/finance/invoices/inv-10800/settlement-terms')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send({
        expectedVersion: 0,
        expectedAmount: 50_000_000,
        terms: [
          {
            amountKind: 'remainder',
            amount: null,
            methods: ['cash'],
            dueBasis: 'after-invoice',
            dueDate: null,
            dueDays: 0,
          },
        ],
      })
      .expect(204);
    const query = { detailCode: PANAHANDEH.detailCode };

    const inStep = await plan(query);
    await seed('invoices', { invoices: [] });
    const gone = await plan();

    expect(inStep.body).toMatchObject({
      entries: [
        {
          column: 'firm',
          date: '2026-12-24',
          amount: 50_000_000,
          customer: PANAHANDEH,
          title: 'قسط 1 · فاکتور 10800',
          proformaReference: null,
          invoiceReference: 'inv-10800',
        },
      ],
      decisions: [],
      invoicesWithoutTerms: { count: 0, amount: 0 },
    });
    const { decisions } = gone.body as { decisions: unknown[] };
    expect(decisions.at(-1)).toEqual({
      kind: 'sales-invoice-mismatch',
      dueDate: null,
      amount: 50_000_000,
      customer: null,
      title: 'فاکتور inv-10800',
      proformaReference: null,
      invoiceReference: 'inv-10800',
    });
  });

  async function saved(path: string, body: object, method = 'post') {
    const agent = request(sut.app.getHttpServer());
    const url = `/api/finance/${path}`;
    const response = await (method === 'put' ? agent.put(url) : agent.post(url))
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send(body);
    expect([response.status, response.body]).toEqual([204, {}]);
  }

  async function read<T>(path: string, query: object = {}): Promise<T> {
    const response = await request(sut.app.getHttpServer())
      .get(`/api/finance/${path}`)
      .query(query)
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    expect(response.status).toBe(200);
    return response.body as T;
  }

  describe('once a paid pro-forma is voided or closed (area 7b)', () => {
    const REF = 'in-memory-1';
    interface Plan {
      totals: { received: number; firm: number; forecast: number };
      entries: { column: string; proformaReference: string | null }[];
      decisions: { kind: string }[];
      waiting: { credit: number };
    }

    const wholePlan = () =>
      read<Plan>('sales-plan', { from: '2026-11-22', to: '2027-03-20' });

    /** 50,000,000 approved, all of it a prepayment due on 1405/09/14 (overdue today) unless `terms` says otherwise. */
    async function approved(terms: object[]) {
      await seed('proformas', {
        proformas: [
          {
            series: 20,
            number: '1405091401',
            date: '2026-11-29',
            validUntil: null,
            customer: CUSTOMER,
            finalAmount: 50_000_000,
          },
        ],
      });
      await saved(
        `proformas/${REF}/settlement-terms`,
        { expectedVersion: 0, terms },
        'put',
      );
      await saved(`proformas/${REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-02',
      });
    }

    async function prepaymentId() {
      const { obligations } = await read<{
        obligations: { id: string; termTitle: string }[];
      }>(`proformas/${REF}`);
      return obligations.find(({ termTitle }) => termTitle === 'پیش‌پرداخت')!
        .id;
    }

    async function payPrepayment(amount: number) {
      await seed('receipts', {
        receipts: [
          {
            voucherNumber: '520',
            date: '2026-12-05',
            customer: CUSTOMER,
            description: 'واریز به ملی 6007',
            amount,
          },
        ],
        cheques: [],
      });
      accounts.holds(
        allocatedToSales(
          CustomerAccount.opened(CUSTOMER.detailCode),
          'rcp-520-1',
        ),
      );
      await saved('customer-account/allocations', {
        detailCode: CUSTOMER.detailCode,
        expectedVersion: 1,
        receiptReference: 'rcp-520-1',
        rows: [
          {
            proformaReference: REF,
            obligationId: await prepaymentId(),
            amount,
          },
        ],
      });
    }

    it('keeps the received money where it was and shows it as unspent credit', async () => {
      await approved([term(true, 30_000_000, 3), term(false, null, 60)]);
      await payPrepayment(20_000_000);
      const before = await wholePlan();

      await saved(`proformas/${REF}/voiding`, {
        expectedStatus: 'approved',
        reason: 'انصراف مشتری',
        expectedToCredit: 20_000_000,
      });

      const after = await wholePlan();
      expect(before.totals.received).toBe(20_000_000);
      expect(before.waiting.credit).toBe(0);
      expect(after.totals.received).toBe(20_000_000);
      expect(after.waiting.credit).toBe(20_000_000);
      expect(after.totals).toMatchObject({ firm: 0, forecast: 0 });
    });

    it('puts what a close released in no column, and overdue nowhere', async () => {
      await approved([term(true, 30_000_000, 3), term(false, null, 60)]);
      await payPrepayment(20_000_000);
      const before = await wholePlan();

      await saved(`proformas/${REF}/closure`, {
        expectedStatus: 'approved',
        reason: 'تحویل کامل',
        expectedToCredit: 20_000_000,
        expectedReleased: 30_000_000,
      });

      const after = await wholePlan();
      // The unpaid 10,000,000 was overdue since 1405/09/14.
      expect(before.decisions.map(({ kind }) => kind)).toEqual([
        'overdue-firm',
      ]);
      expect(after.decisions).toEqual([]);
      expect(after.totals).toMatchObject({
        received: 20_000_000,
        firm: 0,
        forecast: 0,
      });
      expect(
        after.entries.filter((entry) => entry.proformaReference === REF),
      ).toEqual([]);
      expect(after.waiting.credit).toBe(20_000_000);
    });

    it('gives a return’s credit back once the prepayment it paid is voided (area 7)', async () => {
      await approved([term(true, 30_000_000, 3), term(false, null, 60)]);
      await seed('invoices', {
        invoices: [
          {
            number: '10800',
            date: '2026-12-04',
            totalAmount: 5_000_000,
            customer: CUSTOMER,
            lines: [],
          },
        ],
      });
      await saved(
        'invoices/inv-10800/settlement-terms',
        {
          expectedVersion: 0,
          expectedAmount: 5_000_000,
          terms: [
            {
              amountKind: 'remainder',
              amount: null,
              methods: ['cash'],
              dueBasis: 'after-invoice',
              dueDate: null,
              dueDays: 0,
            },
          ],
        },
        'put',
      );
      await seed('receipts', {
        receipts: [
          {
            voucherNumber: '520',
            date: '2026-12-05',
            customer: CUSTOMER,
            description: 'واریز به ملی 6007',
            amount: 5_000_000,
          },
        ],
        cheques: [],
      });
      const invoice = await read<{ obligations: { id: string }[] }>(
        'invoices/inv-10800',
      );
      accounts.holds(
        allocatedToSales(
          CustomerAccount.opened(CUSTOMER.detailCode),
          'rcp-520-1',
        ),
      );
      await saved('customer-account/allocations', {
        detailCode: CUSTOMER.detailCode,
        expectedVersion: 1,
        receiptReference: 'rcp-520-1',
        rows: [
          {
            invoiceReference: 'inv-10800',
            obligationId: invoice.obligations[0].id,
            amount: 5_000_000,
          },
        ],
      });
      await seed('returns', {
        returns: [
          {
            number: '7811',
            date: '2026-12-06',
            customer: CUSTOMER,
            lines: [
              {
                invoiceNumber: '10800',
                proformaNumber: null,
                amount: 5_000_000,
              },
            ],
          },
        ],
      });
      const { returns } = await read<{ returns: { reference: string }[] }>(
        'customer-account',
        { detailCode: CUSTOMER.detailCode },
      );
      await saved('customer-account/return-decisions', {
        detailCode: CUSTOMER.detailCode,
        expectedVersion: 2,
        partReference: returns[0].reference,
        expectedAmount: 5_000_000,
        rows: [],
      });
      await saved('customer-account/credit-spends', {
        detailCode: CUSTOMER.detailCode,
        expectedVersion: 3,
        rows: [
          {
            proformaReference: REF,
            obligationId: await prepaymentId(),
            amount: 5_000_000,
          },
        ],
      });
      const spent = await wholePlan();

      await saved(`proformas/${REF}/voiding`, {
        expectedStatus: 'approved',
        reason: 'انصراف مشتری',
        expectedToCredit: 5_000_000,
      });

      const after = await wholePlan();
      expect([spent.waiting.credit, after.waiting.credit]).toEqual([
        0, 5_000_000,
      ]);
      expect(after.totals.received).toBe(spent.totals.received);
      expect(after.decisions).toEqual([]);
    });
  });

  it('refuses a range that ends before it starts', async () => {
    const response = await plan({ from: '2026-12-31', to: '2026-12-22' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(
      problem(
        'sales-plan-range-invalid',
        400,
        'پایان بازه نباید پیش از آغاز آن باشد.',
      ),
    );
  });

  it('refuses a range that is too long', async () => {
    const response = await plan({
      by: 'day',
      from: '2026-03-21',
      to: '2027-08-23',
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(
      problem(
        'sales-plan-range-too-long',
        400,
        'بازه گزارش حداکثر 120 ماه یا 366 روز است.',
      ),
    );
  });

  it.each([
    { by: 'week' },
    { by: '' },
    { from: '1405/10/01' },
    { from: '1405-10-01' }, // a Jalali date sent as if it were ISO
    { from: '9999-12-31' },
    { to: '2026-02-30' },
    { detailCode: '' },
    { customer: '02/1/002' },
  ])('refuses the malformed query %j', async (query) => {
    const response = await plan(query);

    expect(response.status).toBe(400);
    expect(response.body).toEqual(problem('validation-error', 400));
  });

  it.each(NON_FINANCE_ROLES)('is forbidden to the %s', async (role) => {
    const response = await plan({}, role);

    expect(response.status).toBe(403);
  });

  it('asks for a sign-in', async () => {
    const response = await request(sut.app.getHttpServer()).get(
      '/api/finance/sales-plan',
    );

    expect(response.status).toBe(401);
  });

  it('answers 503 when the sales data cannot be read', async () => {
    jest
      .spyOn(
        sut.app.get(InMemorySalesDocuments),
        'invoicesWithoutProformaSince',
      )
      .mockRejectedValue(SalesDataUnavailable.because('connection refused'));

    const response = await plan();

    expect(response.status).toBe(503);
    expect(response.body).toEqual(problem('sales-data-unavailable', 503));
  });

  it('fails rather than round an amount a JSON number cannot carry', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const large = {
      number: '1',
      date: '2026-12-24',
      totalAmount: Number.MAX_SAFE_INTEGER,
      lines: [],
    };
    await seed('invoices', { invoices: [large, { ...large, number: '2' }] });

    const response = await plan();

    expect(response.status).toBe(500);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('beyond what a JSON number carries exactly'),
    );
  });
});
