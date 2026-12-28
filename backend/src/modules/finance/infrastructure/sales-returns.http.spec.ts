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
import { DynamicModule } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestingModule } from './testing/finance-testing.module';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';

// Area 7's routes over HTTP (the plan's pinned contract), every record in
// memory: design §5.3's example. Pro-forma 1405090801 of 100,000,000 with the
// BRD's terms, its invoice 10347 of 20,000,000 converted into two instalments
// of 7,000,000 (a share of 6,000,000 already prepaid), returned whole by 7811.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const CODE = '02/1/002';
const CUSTOMER = { detailCode: CODE, name: 'الکتریک پارس' };
const REF = 'in-memory-1';
const INVOICE = 'inv-10347';
const PART = 'ret-7811-10347-1405090801';
const ANY_ID: unknown = expect.any(String);
const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);
const DECISIONS = 'customer-account/return-decisions';
const UNDO = 'customer-account/return-decision-undo';

const BRD_TERMS = [
  {
    prepayment: true,
    amountKind: 'fixed',
    amount: 30_000_000,
    methods: ['cash'],
    dueBasis: 'after-approval',
    dueDate: null,
    dueDays: 3,
    deliveryNumber: null,
  },
  {
    prepayment: false,
    amountKind: 'fixed',
    amount: 35_000_000,
    methods: ['cheque'],
    dueBasis: 'after-invoice',
    dueDate: null,
    dueDays: 30,
    deliveryNumber: 1,
  },
  {
    prepayment: false,
    amountKind: 'remainder',
    amount: null,
    methods: ['cheque'],
    dueBasis: 'after-invoice',
    dueDate: null,
    dueDays: 60,
    deliveryNumber: 1,
  },
];

const INVOICE_10347 = {
  number: '10347',
  date: '2026-12-05',
  customer: CUSTOMER,
  totalAmount: 20_000_000,
  lines: [{ proformaNumber: '1405090801', amount: 20_000_000 }],
};

function returnOf(
  invoiceNumber: string | null,
  proformaNumber: string | null,
  amount = 20_000_000,
) {
  return {
    number: '7811',
    date: '2026-12-06',
    customer: CUSTOMER,
    lines: [{ invoiceNumber, proformaNumber, amount }],
  };
}

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

interface Row {
  obligationId: string;
  title: string;
  dueDate: string;
  stillOwed: number;
  amount: number;
}

interface Part {
  reference: string;
  blockedBy: string | null;
  proposal: { proformaVersion: number | null; rows: Row[] } | null;
  decision: { id: string; proformaVersion: number | null } | null;
}

interface Account {
  version: number;
  creditBalance: number;
  flags: string[];
  returns: Part[];
  settlements: { id: string; kind: string; salesReturn: unknown }[];
  history: { action: string; salesReturn: unknown }[];
}

interface Proposal {
  version: number;
  invoice: { amountForProforma: number };
  firm: unknown[];
  shrinks: { obligationId: string; shrink: number; remainderDueDate: string }[];
}

interface Proforma {
  version: number;
  flags: string[];
  invoices: { reference: string; returns: Part[] }[];
  obligations: { termTitle: string; settlements: unknown[] }[];
  history: { move: string; salesReturn: unknown }[];
}

describe('sales returns over HTTP (area 7)', () => {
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
    await seed('proformas', {
      proformas: [
        {
          series: 20,
          number: '1405090801',
          date: '2026-11-29',
          validUntil: '2026-12-11',
          customer: CUSTOMER,
          finalAmount: 100_000_000,
        },
      ],
    });
    await seed('invoices', { invoices: [INVOICE_10347] });
    await seed('returns', { returns: [returnOf('10347', '1405090801')] });
    await approveWithBrdTerms();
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

  async function send(
    path: string,
    body: object,
    role = Role.SalesAccountant,
    method: 'post' | 'put' = 'post',
  ) {
    return request(sut.app.getHttpServer())
      [method](`/api/finance/${path}`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  async function saved(path: string, body: object, method?: 'post' | 'put') {
    const response = await send(path, body, Role.SalesAccountant, method);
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

  const account = () => read<Account>('customer-account', { detailCode: CODE });
  const proforma = () => read<Proforma>(`proformas/${REF}`);
  const plan = () =>
    read<{ decisions: { kind: string }[]; waiting: { credit: number } }>(
      'sales-plan',
      { by: 'month' },
    );

  async function approveWithBrdTerms() {
    const at = `proformas/${REF}`;
    await saved(
      `${at}/deliveries`,
      {
        expectedVersion: 0,
        deliveries: [{ number: 1, date: '2026-12-26', note: null }],
      },
      'put',
    );
    await saved(
      `${at}/settlement-terms`,
      { expectedVersion: 1, terms: BRD_TERMS },
      'put',
    );
    await saved(`${at}/approval`, {
      expectedStatus: 'awaiting',
      approvalDate: '2026-12-03',
    });
  }

  async function convert(invoice = INVOICE) {
    const at = `proformas/${REF}/invoices/${invoice}`;
    const shown = await read<Proposal>(`${at}/conversion-proposal`);
    await saved(`${at}/conversion`, {
      expectedVersion: shown.version,
      expectedInvoiceAmount: shown.invoice.amountForProforma,
      firm: (shown.firm as Record<string, unknown>[]).map(
        ({ termPosition, amount, dueDate }) => ({
          termPosition,
          amount,
          dueDate,
        }),
      ),
      shrinks: shown.shrinks.map(
        ({ obligationId, shrink, remainderDueDate }) => ({
          obligationId,
          shrink,
          remainderDueDate,
        }),
      ),
    });
  }

  /** The decision as the page proposes it, `overrides` aside. */
  async function asProposed(overrides: object = {}) {
    const { version, returns } = await account();
    return {
      detailCode: CODE,
      expectedVersion: version,
      partReference: returns[0].reference,
      expectedAmount: 20_000_000,
      rows: (returns[0].proposal?.rows ?? []).map(
        ({ obligationId, amount }) => ({ obligationId, amount }),
      ),
      ...overrides,
    };
  }

  async function forecast(overrides: object = {}) {
    const { version } = await proforma();
    return {
      amount: 20_000_000,
      date: '2027-03-10',
      expectedProformaVersion: version,
      ...overrides,
    };
  }

  async function undoing(overrides: object = {}) {
    const { version, returns } = await account();
    return {
      detailCode: CODE,
      expectedVersion: version,
      decisionId: returns[0].decision?.id ?? 'none',
      expectedProformaVersion: returns[0].decision?.proformaVersion,
      reason: 'کالا برنگشت',
      ...overrides,
    };
  }

  it('shows an undecided return with its proposal on the three pages, flagged on the lists', async () => {
    await convert();

    const shown = await account();

    expect(shown.flags).toEqual(['undecided-return']);
    expect(shown.returns).toEqual([
      {
        reference: PART,
        inNosa: true,
        number: '7811',
        date: '2026-12-06',
        amount: 20_000_000,
        invoice: { reference: INVOICE, number: '10347' },
        proforma: { reference: REF, number: '1405090801' },
        detailCode: CODE,
        status: 'undecided',
        flags: ['undecided-return'],
        blockedBy: null,
        proposal: {
          reduction: 14_000_000,
          credit: 6_000_000,
          mayForecast: true,
          proformaVersion: 4,
          rows: [
            {
              obligationId: ANY_ID,
              title: 'قسط 2 فاکتور 10347',
              dueDate: ANY_ID,
              stillOwed: 7_000_000,
              amount: 7_000_000,
            },
            {
              obligationId: ANY_ID,
              title: 'قسط 1 فاکتور 10347',
              dueDate: ANY_ID,
              stillOwed: 7_000_000,
              amount: 7_000_000,
            },
          ],
        },
        decision: null,
      },
    ]);
    expect(await proforma()).toMatchObject({
      invoices: [{ returns: shown.returns }],
    });
    expect(await read(`invoices/${INVOICE}`)).toMatchObject({
      number: '10347',
      date: '2026-12-05',
      customer: CUSTOMER,
      amount: 0,
      terms: null,
      canSaveTerms: false,
      openProformas: [],
      returns: shown.returns,
    });
    for (const list of ['customer-accounts', 'proformas']) {
      const { items } = await read<{ items: { flags: string[] }[] }>(list);
      expect(items[0].flags).toContain('undecided-return');
    }
  });

  it('decides a return with goods back into forecast, then undoes it, both named in the two histories', async () => {
    await convert();

    await saved(DECISIONS, await asProposed({ forecast: await forecast() }));

    const decided = await account();
    const named = {
      reference: PART,
      number: '7811',
      invoice: { reference: INVOICE, number: '10347' },
    };
    expect(decided).toMatchObject({
      version: 1,
      creditBalance: 6_000_000,
      flags: [],
      history: [{ action: 'decide-return', amount: 20_000_000 }],
    });
    expect(decided.returns[0]).toMatchObject({
      status: 'decided',
      proposal: null,
      decision: {
        id: ANY_ID,
        reduction: 14_000_000,
        credit: 6_000_000,
        forecast: { amount: 20_000_000, date: '2027-03-10' },
        at: NOW.toISOString(),
        proformaVersion: 5,
      },
    });
    expect(
      decided.settlements.map(({ kind, salesReturn }) => [kind, salesReturn]),
    ).toEqual([
      ['return', named],
      ['return', named],
      ['return-credit', named],
    ]);
    const onProforma = await proforma();
    expect(onProforma.obligations).toContainEqual(
      expect.objectContaining({
        termTitle: 'قسط 1',
        invoice: { reference: INVOICE, number: '10347' },
        stillOwed: 0,
        settlements: [
          {
            id: ANY_ID,
            kind: 'return',
            amount: 7_000_000,
            accountDetailCode: CODE,
            receipt: null,
            returnNumber: '7811',
          },
        ],
      }),
    );
    expect(onProforma.obligations).toContainEqual(
      expect.objectContaining({ termTitle: 'پیش‌بینی مرجوعی 7811' }),
    );

    await saved(UNDO, await undoing());

    const undone = await account();
    expect(undone.creditBalance).toBe(0);
    expect(undone.returns[0]).toMatchObject({ status: 'undecided' });
    expect(
      undone.history.map(({ action, salesReturn }) => [action, salesReturn]),
    ).toEqual([
      ['undo-return', named],
      ['decide-return', named],
    ]);
    const { history, obligations } = await proforma();
    expect(
      history.slice(0, 2).map(({ move, salesReturn }) => [move, salesReturn]),
    ).toEqual([
      ['undo-return', named],
      ['decide-return', named],
    ]);
    expect(obligations).toContainEqual(
      expect.objectContaining({
        termTitle: 'پیش‌بینی مرجوعی 7811',
        outReason: 'return-undone',
      }),
    );
  });

  it.each([
    [
      'a return Nosa does not hold',
      { partReference: 'ret-0' },
      problem('return-not-found', 404, 'این مرجوعی یافت نشد.'),
    ],
    [
      'an amount that changed',
      { expectedAmount: 19_000_000 },
      problem(
        'return-amount-changed',
        409,
        'مبلغ این مرجوعی در نوسا تغییر کرده است؛ دوباره ببینید.',
      ),
    ],
    [
      'reductions that fall short',
      { rows: [] },
      problem(
        'return-reduction-mismatch',
        400,
        'جمع کسر از تعهدات باید 14,000,000 ریال باشد.',
      ),
    ],
    [
      'another version of the account',
      { expectedVersion: 7 },
      problem('customer-account-changed', 409),
    ],
  ])('refuses %s', async (_case, overrides, expected) => {
    await convert();

    const response = await send(DECISIONS, await asProposed(overrides));

    expect(response.body).toEqual(expected);
  });

  it.each([
    [
      { amount: 20_000_001 },
      problem(
        'return-forecast-amount-invalid',
        400,
        'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.',
      ),
    ],
    [
      { date: '2026-12-05' },
      problem(
        'return-forecast-before-return',
        400,
        'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.',
      ),
    ],
    [{ expectedProformaVersion: 3 }, problem('proforma-changed', 409)],
  ])('refuses a forecast of %j', async (overrides, expected) => {
    await convert();

    const response = await send(
      DECISIONS,
      await asProposed({ forecast: await forecast(overrides) }),
    );

    expect(response.body).toEqual(expected);
  });

  it('refuses a return decided already', async () => {
    await convert();
    const proposed = await asProposed();
    await saved(DECISIONS, proposed);

    const response = await send(DECISIONS, { ...proposed, expectedVersion: 1 });

    expect(response.body).toEqual(
      problem('return-already-decided', 409, 'این مرجوعی تعیین تکلیف شده است.'),
    );
  });

  it.each([
    [
      'not converted',
      returnOf('10347', '1405090801'),
      'invoice-not-converted',
      problem(
        'return-invoice-not-converted',
        400,
        'ابتدا فاکتور را تبدیل کنید.',
      ),
    ],
    [
      'without terms of its own',
      returnOf('10347', null),
      'invoice-without-terms',
      problem(
        'return-invoice-without-terms',
        400,
        'ابتدا شرایط تسویه فاکتور را ثبت کنید.',
      ),
    ],
    [
      'not found',
      returnOf(null, null),
      null,
      problem(
        'return-before-start',
        400,
        'فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.',
      ),
    ],
  ])(
    'refuses a return whose invoice is %s, as its page says',
    async (_case, returned, blockedBy, expected) => {
      await seed('returns', { returns: [returned] });

      const response = await send(DECISIONS, await asProposed());

      expect(response.body).toEqual(expected);
      expect(await account()).toMatchObject({
        returns: [{ blockedBy, proposal: null }],
      });
    },
  );

  it('refuses while a bounced cheque that paid the invoice is undecided', async () => {
    await convert();
    const cheque = {
      voucherNumber: '530',
      number: '594227',
      bank: null,
      dueDate: '2026-12-05',
      detailCode: CODE,
      amount: 7_000_000,
    };
    const receipts = [
      {
        voucherNumber: '530',
        date: '2026-12-05',
        customer: CUSTOMER,
        description: 'دریافت چک',
        amount: 7_000_000,
      },
    ];
    await seed('receipts', { receipts, cheques: [cheque] });
    const proposed = await asProposed();
    const [paid, other] = proposed.rows;
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CODE), 'chq-530-594227'),
    );
    await saved('customer-account/allocations', {
      detailCode: CODE,
      expectedVersion: 1,
      receiptReference: 'chq-530-594227',
      rows: [
        {
          proformaReference: REF,
          obligationId: paid.obligationId,
          amount: 7_000_000,
        },
      ],
    });
    await seed('receipts', {
      receipts,
      cheques: [{ ...cheque, moves: [{ to: 'bounced', date: '2026-12-06' }] }],
    });

    const response = await send(DECISIONS, {
      ...proposed,
      expectedVersion: 2,
      rows: [other],
    });

    expect(response.body).toEqual(
      problem(
        'return-cheque-undecided',
        409,
        'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.',
      ),
    );
  });

  it('refuses the undo of no decision, one without the pro-forma’s version, and one without a reason', async () => {
    await convert();
    const none = await send(UNDO, await undoing());
    await saved(DECISIONS, await asProposed({ forecast: await forecast() }));

    const stale = await send(
      UNDO,
      await undoing({ expectedProformaVersion: undefined }),
    );
    const silent = await send(UNDO, await undoing({ reason: ' ' }));

    expect(none.body).toEqual(
      problem('return-decision-not-found', 404, 'این تصمیم یافت نشد.'),
    );
    expect(stale.body).toEqual(problem('proforma-changed', 409));
    expect(silent.body).toEqual(problem('proforma-move-reason-required', 400));
  });

  it('refuses the undo once an invoice was converted from what went back into forecast', async () => {
    await convert();
    await saved(DECISIONS, await asProposed({ forecast: await forecast() }));
    await seed('invoices', {
      invoices: [
        INVOICE_10347,
        {
          ...INVOICE_10347,
          number: '10500',
          totalAmount: 100_000_000,
          lines: [{ proformaNumber: '1405090801', amount: 100_000_000 }],
        },
      ],
    });
    await convert('inv-10500');

    const response = await send(UNDO, await undoing());

    expect(response.body).toEqual(
      problem(
        'returned-forecast-converted',
        409,
        'پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن تبدیل را برگردانید.',
      ),
    );
  });

  it('keeps the invoice converted while its return is decided, though nothing settles it any more', async () => {
    await convert();
    await seed('receipts', {
      receipts: [
        {
          voucherNumber: '520',
          date: '2026-12-05',
          customer: CUSTOMER,
          description: 'واریز به ملی 6007',
          amount: 14_000_000,
        },
      ],
      cheques: [],
    });
    const { rows } = await asProposed();
    accounts.holds(allocatedToSales(CustomerAccount.opened(CODE), 'rcp-520-1'));
    await saved('customer-account/allocations', {
      detailCode: CODE,
      expectedVersion: 1,
      receiptReference: 'rcp-520-1',
      rows: rows.map((row) => ({ ...row, proformaReference: REF })),
    });
    await saved(DECISIONS, await asProposed());
    const decided = await account();
    let { version } = decided;
    for (const { id, kind } of decided.settlements) {
      if (kind !== 'allocation') continue;
      await saved('customer-account/allocation-undo', {
        detailCode: CODE,
        expectedVersion: version,
        allocationId: id,
        reason: 'اشتباه ثبت شد',
      });
      version += 1;
    }

    const onProforma = await proforma();
    const response = await send(
      `proformas/${REF}/invoices/${INVOICE}/conversion-undo`,
      {
        expectedVersion: onProforma.version,
        reason: 'اشتباه تبدیل شد',
      },
    );

    expect(response.body).toEqual(
      problem(
        'invoice-return-decided',
        409,
        'برای این فاکتور مرجوعی تعیین تکلیف شده است؛ ابتدا آن تصمیم را برگردانید.',
      ),
    );
    const { flags } = await account();
    expect(flags).toContain('return-mismatch');
  });

  it('refuses a malformed body', async () => {
    const response = await send(DECISIONS, {
      detailCode: CODE,
      expectedVersion: 0,
      partReference: PART,
      expectedAmount: 1.5,
      rows: 'none',
      forecast: { amount: 1, date: '2026-02-30', expectedProformaVersion: 0 },
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(problem('validation-error', 400));
  });

  it.each(NON_FINANCE_ROLES)('refuses %s both writes', async (role) => {
    const statuses = [
      await send(DECISIONS, {}, role),
      await send(UNDO, {}, role),
    ].map(({ status }) => status);

    expect(statuses).toEqual([403, 403]);
  });

  it('refuses both writes without a sign-in', async () => {
    for (const path of [DECISIONS, UNDO]) {
      const response = await request(sut.app.getHttpServer())
        .post(`/api/finance/${path}`)
        .send({});
      expect(response.status).toBe(401);
    }
  });

  it('answers 503 when Nosa cannot be read', async () => {
    const source = sut.app.get(InMemorySalesDocuments);
    const refused = SalesDataUnavailable.because('connection refused');
    await convert();
    const proposed = await asProposed();
    jest.spyOn(source, 'returnsSince').mockRejectedValue(refused);
    jest.spyOn(source, 'returnsByReferences').mockRejectedValue(refused);

    const page = await request(sut.app.getHttpServer())
      .get('/api/finance/customer-account')
      .query({ detailCode: CODE })
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    const write = await send(DECISIONS, proposed);

    expect([page.status, write.status]).toEqual([503, 503]);
  });

  it('shows an undecided return in the sales plan until it is decided', async () => {
    await convert();

    const before = await plan();
    await saved(DECISIONS, await asProposed());
    const after = await plan();

    expect(before.decisions).toContainEqual({
      kind: 'undecided-return',
      dueDate: null,
      amount: 14_000_000,
      customer: CUSTOMER,
      title: 'فاکتور 10347 · 1405090801',
      proformaReference: null,
      invoiceReference: null,
    });
    expect(after.decisions.map(({ kind }) => kind)).not.toContain(
      'undecided-return',
    );
    expect(after.waiting.credit).toBe(6_000_000);
  });
});
