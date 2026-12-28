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
import { INVOICE_CUSTOMER } from '@finance/application/support/invoice-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { Clock, Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { DynamicModule } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestingModule } from './testing/finance-testing.module';

// The routes of the invoices without a pro-forma over HTTP (area 3b's pinned
// contract), with the records in memory: no database here. The Gherkin's
// invoice 10800 of «پناهنده»: 50,000,000, dated 1405/10/03 (2026-12-24).

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

/** 10:00 on 1405/09/16 (2026-12-07) in Tehran — in the past: a token expires by this clock. */
const NOW = new Date('2026-12-07T06:30:00.000Z');
const REF = 'inv-10800';
/** Any id: the domain gives it. */
const ANY_ID: unknown = expect.any(String);

const INVOICE = {
  number: '10800',
  date: '2026-12-24',
  totalAmount: 50_000_000,
  customer: INVOICE_CUSTOMER,
  lines: [] as { proformaNumber: string; amount: number }[],
};

const FIRST = {
  amountKind: 'percentage',
  amount: 40,
  methods: ['cash'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 0,
};
const SECOND = {
  amountKind: 'remainder',
  amount: null,
  methods: ['cheque'],
  dueBasis: 'date',
  dueDate: '2027-02-22',
  dueDays: null,
};

const TERMS = {
  expectedVersion: 0,
  expectedAmount: 50_000_000,
  terms: [FIRST, SECOND],
};

const LISTED_WITHOUT_TERMS = {
  reference: REF,
  inNosa: true,
  number: '10800',
  date: '2026-12-24',
  customer: INVOICE_CUSTOMER,
  amount: 50_000_000,
  totalAmount: 50_000_000,
  status: 'without-terms',
  stillOwed: null,
  flags: [],
};

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

interface Detail {
  version: number;
  obligations: { id: string; stillOwed: number }[];
  [field: string]: unknown;
}

describe('invoices without a pro-forma over HTTP (area 3b)', () => {
  let sut: SignedInTestApp;
  let accounts: InMemoryCustomerAccountRepository;

  async function started(
    ...overrides: { token: unknown; useValue: unknown }[]
  ): Promise<SignedInTestApp> {
    const finance: DynamicModule = FinanceModule.register(TEST_STACK);
    const statuses = new InMemoryProformaStatusRepository();
    accounts = new InMemoryCustomerAccountRepository();
    const agreements = new InMemoryInvoiceAgreementRepository();
    return signedInTestApp(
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
        ...(overrides as { token: string; useValue: unknown }[]),
      ],
    );
  }

  beforeEach(async () => {
    sut = await started();
    await seedInvoices([INVOICE]);
  });

  afterEach(async () => {
    await sut.app.close();
  });

  async function seed(what: string, body: object) {
    await request(sut.app.getHttpServer())
      .post(`/api/testing/finance/${what}`)
      .send(body)
      .expect(204);
  }

  async function seedInvoices(invoices: object[]) {
    await seed('invoices', { invoices });
  }

  async function get(path = '', role = Role.SalesManager) {
    return request(sut.app.getHttpServer())
      .get(`/api/finance/invoices${path}`)
      .set('Authorization', await sut.bearerFor(role));
  }

  async function save(
    overrides: Record<string, unknown> = {},
    role = Role.SalesAccountant,
  ) {
    return request(sut.app.getHttpServer())
      .put(`/api/finance/invoices/${REF}/settlement-terms`)
      .set('Authorization', await sut.bearerFor(role))
      .send({ ...TERMS, ...overrides });
  }

  async function remove(body: object, role = Role.SalesAccountant) {
    return request(sut.app.getHttpServer())
      .post(`/api/finance/invoices/${REF}/settlement-terms-removal`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  async function saved(overrides: Record<string, unknown> = {}) {
    const response = await save(overrides);
    expect(response.status).toBe(204);
  }

  async function detail(): Promise<Detail> {
    const response = await get(`/${REF}`);
    expect(response.status).toBe(200);
    return response.body as Detail;
  }

  /** 5,000,000 of the first instalment, paid by a deposit of the customer. */
  async function paid() {
    await seed('receipts', {
      receipts: [
        {
          voucherNumber: '520',
          date: '2026-12-25',
          customer: INVOICE_CUSTOMER,
          description: null,
          amount: 5_000_000,
        },
      ],
      cheques: [],
    });
    const { obligations } = await detail();
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(INVOICE_CUSTOMER.detailCode),
        'rcp-520-1',
      ),
    );
    await request(sut.app.getHttpServer())
      .post('/api/finance/customer-account/allocations')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send({
        detailCode: INVOICE_CUSTOMER.detailCode,
        expectedVersion: 1,
        receiptReference: 'rcp-520-1',
        rows: [
          {
            invoiceReference: REF,
            obligationId: obligations[0].id,
            amount: 5_000_000,
          },
        ],
      })
      .expect(204);
  }

  async function proforma(path: string, body: object, method = 'post') {
    return request(sut.app.getHttpServer())
      [method as 'post' | 'put'](`/api/finance/proformas/in-memory-1/${path}`)
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send(body);
  }

  async function convert() {
    const proposal = await request(sut.app.getHttpServer())
      .get(
        `/api/finance/proformas/in-memory-1/invoices/${REF}/conversion-proposal`,
      )
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    const { firm, shrinks, version } = proposal.body as {
      version: number;
      firm: { termPosition: number; amount: number; dueDate: string }[];
      shrinks: {
        obligationId: string;
        shrink: number;
        remainderDueDate: string;
      }[];
    };
    return proforma(`invoices/${REF}/conversion`, {
      expectedVersion: version,
      expectedInvoiceAmount: 50_000_000,
      firm: firm.map(({ termPosition, amount, dueDate }) => ({
        termPosition,
        amount,
        dueDate,
      })),
      shrinks: shrinks.map(({ obligationId, shrink, remainderDueDate }) => ({
        obligationId,
        shrink,
        remainderDueDate,
      })),
    });
  }

  it('lists the invoice without terms, and opens it', async () => {
    const list = await get();
    const page = await get(`/${REF}`);

    expect([list.status, list.body]).toEqual([
      200,
      { items: [LISTED_WITHOUT_TERMS] },
    ]);
    expect([page.status, page.body]).toEqual([
      200,
      {
        ...LISTED_WITHOUT_TERMS,
        version: 0,
        terms: null,
        obligations: [],
        openProformas: [],
        returns: [],
        canSaveTerms: true,
        canRemoveTerms: false,
        history: [],
      },
    ]);
  });

  it('saves the terms, and shows them with their obligations and history', async () => {
    await saved();

    expect(await detail()).toEqual({
      ...LISTED_WITHOUT_TERMS,
      status: 'with-terms',
      stillOwed: 50_000_000,
      version: 1,
      terms: [
        { title: 'قسط 1', ...FIRST },
        { title: 'قسط 2', ...SECOND },
      ],
      obligations: [
        {
          id: ANY_ID,
          title: 'قسط 1',
          amount: 20_000_000,
          dueDate: '2026-12-24',
          methods: ['cash'],
          state: 'active',
          settled: 0,
          stillOwed: 20_000_000,
          settlements: [],
        },
        {
          id: ANY_ID,
          title: 'قسط 2',
          amount: 30_000_000,
          dueDate: '2027-02-22',
          methods: ['cheque'],
          state: 'active',
          settled: 0,
          stillOwed: 30_000_000,
          settlements: [],
        },
      ],
      returns: [],
      openProformas: [],
      canSaveTerms: true,
      canRemoveTerms: true,
      history: [
        {
          action: 'register-terms',
          by: expect.any(String) as unknown,
          at: NOW.toISOString(),
          reason: null,
        },
      ],
    });
  });

  it('shows what is not in Nosa any more as nulls', async () => {
    await saved();
    await seedInvoices([]);

    const list = await get();

    expect(list.body).toEqual({
      items: [
        {
          reference: REF,
          inNosa: false,
          number: null,
          date: null,
          customer: null,
          amount: null,
          totalAmount: null,
          status: 'with-terms',
          stillOwed: 50_000_000,
          flags: ['invoice-mismatch'],
        },
      ],
    });
  });

  it('removes the terms with a reason, keeping the obligations out and the history', async () => {
    await saved();

    const response = await remove({ expectedVersion: 1, reason: ' اشتباه ' });

    expect(response.status).toBe(204);
    expect(await detail()).toMatchObject({
      status: 'without-terms',
      stillOwed: null,
      version: 2,
      terms: null,
      obligations: [{ state: 'out' }, { state: 'out' }],
      history: [
        { action: 'remove-terms', reason: 'اشتباه' },
        { action: 'register-terms' },
      ],
    });
  });

  it('shows what paid an obligation, and refuses saving and removing its terms by its title', async () => {
    await saved();
    await paid();
    const refusal = problem(
      'obligation-settled',
      409,
      'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
    );

    const again = await save({ expectedVersion: 1, reason: 'توافق جدید' });
    const removal = await remove({ expectedVersion: 1, reason: 'اشتباه' });

    expect(again.body).toEqual(refusal);
    expect(removal.body).toEqual(refusal);
    expect((again.body as { obligations: string[] }).obligations).toEqual([
      'قسط 1',
    ]);
    expect(await detail()).toMatchObject({
      stillOwed: 45_000_000,
      canSaveTerms: false,
      canRemoveTerms: false,
      obligations: [
        {
          settled: 5_000_000,
          stillOwed: 15_000_000,
          settlements: [
            {
              kind: 'allocation',
              amount: 5_000_000,
              accountDetailCode: '02/5/700',
              receipt: { label: 'دریافت سند 520' },
            },
          ],
        },
        { settled: 0 },
      ],
    });
  });

  it('answers an invoice it does not know as sales-invoice-not-found, on every route', async () => {
    await seedInvoices([]);
    const notFound = problem(
      'sales-invoice-not-found',
      404,
      'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.',
    );

    const page = await get(`/${REF}`);
    const saving = await save();
    const removal = await remove({ expectedVersion: 0, reason: 'اشتباه' });

    for (const response of [page, saving, removal]) {
      expect(response.body).toEqual(notFound);
    }
  });

  it.each<[string, number, string, Record<string, unknown>]>([
    [
      'invoice-agreement-changed',
      409,
      'شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
      { expectedVersion: 3 },
    ],
    [
      'sales-invoice-amount-changed',
      409,
      'مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.',
      { expectedAmount: 40_000_000 },
    ],
    [
      'settlement-terms-multiple-remainders',
      400,
      'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.',
      { terms: [SECOND, SECOND] },
    ],
    [
      'invoice-term-due-before-invoice',
      400,
      'تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.',
      { terms: [{ ...SECOND, dueDate: '2026-12-23' }] },
    ],
    [
      'invoice-terms-total-mismatch',
      400,
      'مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.',
      { terms: [FIRST] },
    ],
  ])('refuses a save as %s', async (type, status, text, overrides) => {
    const response = await save(overrides);

    expect(response.status).toBe(status);
    expect(response.body).toEqual(problem(type, status, text));
  });

  it('refuses a save again without a reason, and a removal without one', async () => {
    await saved();
    const refusal = problem(
      'proforma-move-reason-required',
      400,
      'دلیل را بنویسید.',
    );

    const again = await save({ expectedVersion: 1, reason: ' ' });
    const removal = await remove({ expectedVersion: 1 });

    expect(again.body).toEqual(refusal);
    expect(removal.body).toEqual(refusal);
  });

  it('refuses removing terms already removed as invoice-terms-missing', async () => {
    await saved();
    await remove({ expectedVersion: 1, reason: 'اشتباه' });

    const response = await remove({ expectedVersion: 2, reason: 'اشتباه' });

    expect(response.body).toEqual(
      problem('invoice-terms-missing', 409, 'این فاکتور شرایط تسویه ندارد.'),
    );
  });

  it.each<[string, Record<string, unknown>]>([
    ['no terms', { terms: undefined }],
    ['an empty list', { terms: [] }],
    [
      'a due basis of a pro-forma',
      { terms: [{ ...FIRST, amount: 100, dueBasis: 'after-delivery' }] },
    ],
    ['no due days', { terms: [{ ...FIRST, dueDays: null }] }],
    ['a percentage above 100', { terms: [{ ...FIRST, amount: 101 }] }],
    ['no method', { terms: [{ ...SECOND, methods: [] }] }],
    [
      'a date that does not exist',
      { terms: [{ ...SECOND, dueDate: '2027-02-30' }] },
    ],
    ['no version', { expectedVersion: undefined }],
    ['no amount', { expectedAmount: undefined }],
    ['a reason too long', { reason: 'ا'.repeat(501) }],
  ])('refuses a save with %s as a validation error', async (_, overrides) => {
    const response = await save(overrides);

    expect(response.body).toEqual(problem('validation-error', 400));
  });

  describe('an invoice a pro-forma is behind', () => {
    const PROFORMA = {
      series: 20,
      number: '1405090801',
      date: '2026-11-29',
      validUntil: '2026-12-31',
      customer: INVOICE_CUSTOMER,
      finalAmount: 50_000_000,
    };
    const LINKED = {
      ...INVOICE,
      lines: [{ proformaNumber: '1405090801', amount: 50_000_000 }],
    };

    beforeEach(async () => {
      await seed('proformas', { proformas: [PROFORMA] });
      const terms = await proforma(
        'settlement-terms',
        {
          expectedVersion: 0,
          terms: [
            {
              prepayment: false,
              amountKind: 'remainder',
              amount: null,
              methods: ['cheque'],
              dueBasis: 'after-approval',
              dueDate: null,
              dueDays: 60,
              deliveryNumber: null,
            },
          ],
        },
        'put',
      );
      const approval = await proforma('approval', {
        expectedStatus: 'awaiting',
      });
      if (terms.status !== 204 || approval.status !== 204) {
        throw new Error('The pro-forma was not approved with its terms');
      }
    });

    it('names the customer’s pro-forma not fully invoiced', async () => {
      const { openProformas } = await detail();

      expect(openProformas).toEqual([
        {
          proformaReference: 'in-memory-1',
          proformaNumber: '1405090801',
          amount: 50_000_000,
        },
      ]);
    });

    it('is not converted while its own terms are in force: invoice-has-own-terms', async () => {
      await saved();
      await seedInvoices([LINKED]);

      const conversion = await convert();

      expect(conversion.body).toEqual(
        problem(
          'invoice-has-own-terms',
          409,
          'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.',
        ),
      );
    });

    it('takes no terms while it is still converted: invoice-still-converted', async () => {
      await seedInvoices([LINKED]);
      const conversion = await convert();
      await seedInvoices([INVOICE]);

      const saving = await save();

      expect(conversion.status).toBe(204);
      expect(saving.body).toEqual(
        problem(
          'invoice-still-converted',
          409,
          'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.',
        ),
      );
    });
  });

  it('opens to the finance roles only, each route', async () => {
    const statuses = async (role: Role) => {
      const list = await get('', role);
      const page = await get(`/${REF}`, role);
      const saving = await save({}, role);
      const removal = await remove(
        { expectedVersion: 1, reason: 'اشتباه' },
        role,
      );
      return [list, page, saving, removal].map((response) => response.status);
    };

    expect(await statuses(Role.Management)).toEqual([403, 403, 403, 403]);
    expect(await statuses(Role.SalesManager)).toEqual([200, 200, 204, 204]);
  });

  it('answers 401 without a token', async () => {
    const response = await request(sut.app.getHttpServer()).get(
      '/api/finance/invoices',
    );

    expect(response.status).toBe(401);
  });

  it('answers 503 when the sales data cannot be read', async () => {
    const unreachable = new StubSalesDocuments();
    unreachable.becomesUnreachable();
    const app = await started({
      token: SALES_DOCUMENTS,
      useValue: unreachable,
    });

    const response = await request(app.app.getHttpServer())
      .get('/api/finance/invoices')
      .set('Authorization', await app.bearerFor(Role.SalesManager));
    await app.app.close();

    expect(response.body).toEqual(problem('sales-data-unavailable', 503));
  });
});
