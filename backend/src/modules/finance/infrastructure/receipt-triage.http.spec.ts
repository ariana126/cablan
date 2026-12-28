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
import { Clock, RECEIPT_TRIAGE_ROLES, Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
  testUsernameOf,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { DynamicModule, Logger } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestingModule } from './testing/finance-testing.module';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';

// «دریافت پرداخت» over HTTP, every record in memory: no database here. Nosa
// holds a deposit in voucher 520 and two cheques in 530 of الکتریک پارس, and
// a deposit in 550 of پناهنده, who has nothing else; nothing is decided yet.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

// 10:00 on 1405/09/25 (2026-12-16) in Tehran.
const NOW = new Date('2026-12-16T06:30:00.000Z');
const PARS = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };
const DEPOSIT = 'rcp-520-1';
const PANAHANDEH_DEPOSIT = 'rcp-550-1';
const CHEQUE = 'chq-530-594227';
const OTHER_CHEQUE = 'chq-530-594228';

const RECEIPTS = {
  receipts: [
    {
      voucherNumber: '520',
      date: '2026-12-15',
      customer: PARS,
      description: 'واریز به ملی 6007',
      amount: 20_000_000,
    },
    {
      voucherNumber: '530',
      date: '2026-12-17',
      customer: PARS,
      description: 'دریافت چک از الکتریک پارس به تعداد 2 عدد',
      amount: 15_000_000,
    },
    {
      voucherNumber: '550',
      date: '2026-12-21',
      customer: PANAHANDEH,
      description: 'واریز به ملت',
      amount: 5_000_000,
    },
  ],
  cheques: [
    {
      voucherNumber: '530',
      number: '594228',
      bank: 'ملت',
      dueDate: '2027-02-21',
      detailCode: PARS.detailCode,
      amount: 7_000_000,
    },
    {
      voucherNumber: '530',
      number: '594227',
      bank: 'ملت',
      dueDate: '2027-01-22',
      detailCode: PARS.detailCode,
      amount: 8_000_000,
    },
  ],
};

const OTHER_ROLES = Object.values(Role).filter(
  (role) => !RECEIPT_TRIAGE_ROLES.includes(role),
);

interface TriageList {
  rows: Record<string, unknown>[];
  pendingTotal: unknown;
}

interface DecisionBody {
  detailCode?: unknown;
  receipt?: unknown;
  version?: unknown;
  reason?: unknown;
}

/** A response's status and body, to compare with `problem()`. */
function answerOf({ status, body }: { status: number; body: unknown }) {
  return [status, body];
}

function problem(status: number, type: string): unknown[] {
  return [
    status,
    expect.objectContaining({
      type: `https://my-api-doc.dev/problems/${type}`,
      status,
    }),
  ];
}

describe('the receipt triage over HTTP', () => {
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
    await seed(RECEIPTS);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await sut.app.close();
  });

  async function seed(body: object) {
    await request(sut.app.getHttpServer())
      .post('/api/testing/finance/receipts')
      .send(body)
      .expect(204);
  }

  async function read(path: string, query: object = {}, role = Role.Treasurer) {
    return request(sut.app.getHttpServer())
      .get(`/api/finance/${path}`)
      .query(query)
      .set('Authorization', await sut.bearerFor(role));
  }

  async function send(path: string, body: object, role = Role.Treasurer) {
    return request(sut.app.getHttpServer())
      .post(`/api/finance/${path}`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  /** A decision on the deposit of voucher 520, unless said. */
  async function decide(
    decision: 'to-sales' | 'set-aside',
    body: DecisionBody = {},
    role = Role.Treasurer,
  ) {
    return send(
      `receipt-triage/${decision}`,
      { detailCode: PARS.detailCode, receipt: DEPOSIT, version: 0, ...body },
      role,
    );
  }

  async function decided(
    decision: 'to-sales' | 'set-aside',
    body: DecisionBody = {},
    role = Role.Treasurer,
  ) {
    const response = await decide(decision, body, role);
    expect([response.status, response.body]).toEqual([204, {}]);
  }

  async function list(query: object = {}): Promise<TriageList> {
    const response = await read('receipt-triage', query);
    expect(response.status).toBe(200);
    return response.body as TriageList;
  }

  /** Each row's receipt, state, reason and version, whatever its state. */
  async function standing(receipt: string) {
    const { rows } = await list({ state: 'all' });
    const row = rows.find((each) => each.receipt === receipt);
    return [row?.state, row?.reason, row?.version];
  }

  describe('GET receipt-triage', () => {
    it('opens on the receipts waiting for a decision, the newest first, with their total', async () => {
      await decided('to-sales', {
        detailCode: PANAHANDEH.detailCode,
        receipt: PANAHANDEH_DEPOSIT,
      });

      expect(await list()).toEqual({
        rows: [
          {
            receipt: CHEQUE,
            voucherNumber: '530',
            date: '2026-12-17',
            detailCode: '02/1/002',
            customerName: 'الکتریک پارس',
            kind: 'cheque',
            description: null,
            chequeNumber: '594227',
            chequeDueDate: '2027-01-22',
            amount: 8_000_000,
            state: 'pending',
            reason: null,
            version: 0,
          },
          {
            receipt: OTHER_CHEQUE,
            voucherNumber: '530',
            date: '2026-12-17',
            detailCode: '02/1/002',
            customerName: 'الکتریک پارس',
            kind: 'cheque',
            description: null,
            chequeNumber: '594228',
            chequeDueDate: '2027-02-21',
            amount: 7_000_000,
            state: 'pending',
            reason: null,
            version: 0,
          },
          {
            receipt: DEPOSIT,
            voucherNumber: '520',
            date: '2026-12-15',
            detailCode: '02/1/002',
            customerName: 'الکتریک پارس',
            kind: 'cash',
            description: 'واریز به ملی 6007',
            chequeNumber: null,
            chequeDueDate: null,
            amount: 20_000_000,
            state: 'pending',
            reason: null,
            version: 0,
          },
        ],
        pendingTotal: { count: 3, amount: 35_000_000 },
      });
    });

    it('shows one day’s receipts whatever their state, only the pending ones in the total', async () => {
      await decided('to-sales', { receipt: CHEQUE });

      const shown = await list({ state: 'all', date: '2026-12-17' });

      expect(
        shown.rows.map(({ receipt, state, version }) => [
          receipt,
          state,
          version,
        ]),
      ).toEqual([
        [CHEQUE, 'to-sales', 1],
        [OTHER_CHEQUE, 'pending', 1],
      ]);
      expect(shown.pendingTotal).toEqual({ count: 1, amount: 7_000_000 });
    });

    it.each([
      ['pending', [PANAHANDEH_DEPOSIT, OTHER_CHEQUE], 2, 12_000_000],
      ['to-sales', [CHEQUE], 0, 0],
      ['set-aside', [DEPOSIT], 0, 0],
      [
        'all',
        [PANAHANDEH_DEPOSIT, CHEQUE, OTHER_CHEQUE, DEPOSIT],
        2,
        12_000_000,
      ],
    ])('filters by the state %s', async (state, receipts, count, amount) => {
      await decided('to-sales', { receipt: CHEQUE });
      await decided('set-aside', { version: 1, reason: 'واریز وام شریک است' });

      const shown = await list({ state });

      expect(shown.rows.map(({ receipt }) => receipt)).toEqual(receipts);
      expect(shown.pendingTotal).toEqual({ count, amount });
    });

    it.each([
      ['an unknown state', { state: 'sold' }, 'state'],
      ['a date that does not exist', { date: '2026-02-30' }, 'date'],
      ['a date in another form', { date: '1405/09/26' }, 'date'],
    ])('refuses %s', async (_, query, field) => {
      const response = await read('receipt-triage', query);

      expect(answerOf(response)).toEqual(problem(400, 'validation-error'));
      expect(response.body).toMatchObject({ errors: [{ field }] });
    });

    it('answers 503 when the sales data cannot be read', async () => {
      jest
        .spyOn(sut.app.get(InMemorySalesDocuments), 'receiptsSince')
        .mockRejectedValue(SalesDataUnavailable.because('connection refused'));

      expect(answerOf(await read('receipt-triage'))).toEqual(
        problem(503, 'sales-data-unavailable'),
      );
    });

    it('fails rather than round a total a JSON number cannot carry, and logs it', async () => {
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const line = { ...RECEIPTS.receipts[0], amount: Number.MAX_SAFE_INTEGER };
      await seed({
        receipts: [line, { ...line, voucherNumber: '521' }],
        cheques: [],
      });

      const response = await read('receipt-triage');

      expect(response.status).toBe(500);
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining('beyond what a JSON number carries exactly'),
      );
    });
  });

  describe('POST receipt-triage/to-sales', () => {
    it.each(RECEIPT_TRIAGE_ROLES)(
      'allocates a receipt to sales for the %s',
      async (role) => {
        await decided('to-sales', {}, role);

        expect(await standing(DEPOSIT)).toEqual(['to-sales', null, 1]);
      },
    );

    it('allocates a receipt set aside, with a reason', async () => {
      await decided('set-aside', { reason: 'بابت خرید مس از مشتری است' });

      await decided('to-sales', { version: 1, reason: 'واریز بابت فروش بود' });

      expect(await standing(DEPOSIT)).toEqual([
        'to-sales',
        'واریز بابت فروش بود',
        2,
      ]);
    });

    it.each([
      ['no reason', undefined],
      ['a null reason', null],
      ['a blank reason', '  '],
    ])('refuses a receipt set aside with %s', async (_, reason) => {
      await decided('set-aside', { reason: 'بابت خرید مس از مشتری است' });

      expect(
        answerOf(await decide('to-sales', { version: 1, reason })),
      ).toEqual(problem(400, 'proforma-move-reason-required'));
      expect(await standing(DEPOSIT)).toEqual([
        'set-aside',
        'بابت خرید مس از مشتری است',
        1,
      ]);
    });

    it('refuses a receipt already allocated to sales', async () => {
      await decided('to-sales');

      expect(answerOf(await decide('to-sales', { version: 1 }))).toEqual(
        problem(409, 'receipt-already-to-sales'),
      );
    });
  });

  describe('POST receipt-triage/set-aside', () => {
    it.each(RECEIPT_TRIAGE_ROLES)(
      'sets a receipt aside with a reason for the %s, on a customer known by it alone',
      async (role) => {
        await decided(
          'set-aside',
          {
            detailCode: PANAHANDEH.detailCode,
            receipt: PANAHANDEH_DEPOSIT,
            reason: ' واریز وام شریک است ',
          },
          role,
        );

        expect(await standing(PANAHANDEH_DEPOSIT)).toEqual([
          'set-aside',
          'واریز وام شریک است',
          1,
        ]);
      },
    );

    it('sets aside a receipt allocated to sales that sales used nothing of', async () => {
      await decided('to-sales');

      await decided('set-aside', {
        version: 1,
        reason: 'اشتباه به فروش داده شد',
      });

      expect(await standing(DEPOSIT)).toEqual([
        'set-aside',
        'اشتباه به فروش داده شد',
        2,
      ]);
    });

    it.each([
      ['no reason', undefined],
      ['a null reason', null],
      ['a blank reason', '  '],
    ])('refuses %s, the receipt still pending', async (_, reason) => {
      expect(answerOf(await decide('set-aside', { reason }))).toEqual(
        problem(400, 'proforma-move-reason-required'),
      );
      expect(await standing(DEPOSIT)).toEqual(['pending', null, 0]);
    });

    it('refuses a receipt sales moved to credit', async () => {
      await decided('to-sales');
      const moved = await send(
        'customer-account/credit-moves',
        {
          detailCode: PARS.detailCode,
          expectedVersion: 1,
          receiptReference: DEPOSIT,
          amount: 5_000_000,
        },
        Role.SalesAccountant,
      );
      expect(moved.status).toBe(204);

      expect(
        answerOf(
          await decide('set-aside', {
            version: 2,
            reason: 'اشتباه به فروش داده شد',
          }),
        ),
      ).toEqual(problem(400, 'receipt-has-settlements'));
      expect(await standing(DEPOSIT)).toEqual(['to-sales', null, 2]);
    });

    it('refuses a receipt already set aside', async () => {
      await decided('set-aside', { reason: 'واریز وام شریک است' });

      expect(
        answerOf(await decide('set-aside', { version: 1, reason: 'دوباره' })),
      ).toEqual(problem(409, 'receipt-already-set-aside'));
    });
  });

  describe.each(['to-sales', 'set-aside'] as const)(
    'POST receipt-triage/%s, on the account',
    (decision) => {
      const reason = 'واریز وام شریک است';

      it('refuses a version that is no longer the account’s, before anything else of the receipt', async () => {
        await decided('to-sales', { receipt: CHEQUE });

        expect(
          answerOf(
            await decide(decision, { receipt: 'rcp-999-1', version: 0 }),
          ),
        ).toEqual(problem(409, 'customer-account-changed'));
      });

      it('refuses a write that lost the race', async () => {
        accounts.commitsBeforeNextSave(() =>
          allocatedToSales(CustomerAccount.opened(PARS.detailCode), CHEQUE),
        );

        expect(answerOf(await decide(decision, { reason }))).toEqual(
          problem(409, 'customer-account-changed'),
        );
        expect(await standing(DEPOSIT)).toEqual(['pending', null, 1]);
      });

      it.each([
        ['one Nosa does not hold', { receipt: 'rcp-999-1' }],
        ['one of another customer', { receipt: PANAHANDEH_DEPOSIT }],
        ['one of a customer Nosa does not know', { detailCode: '02/9/999' }],
      ])('does not find %s', async (_, body) => {
        expect(answerOf(await decide(decision, { reason, ...body }))).toEqual(
          problem(404, 'receipt-not-found'),
        );
        expect(accounts.saves).toBe(0);
      });

      it.each([
        ['no detail code', { detailCode: undefined }, 'detailCode'],
        ['an empty receipt', { receipt: '' }, 'receipt'],
        ['no version', { version: undefined }, 'version'],
        ['a version below 0', { version: -1 }, 'version'],
        ['a reason that is no text', { reason: 5 }, 'reason'],
        ['a reason too long', { reason: 'آ'.repeat(501) }, 'reason'],
      ])('refuses a body with %s', async (_, body, field) => {
        const response = await decide(decision, { reason, ...body });

        expect(answerOf(response)).toEqual(problem(400, 'validation-error'));
        expect(response.body).toMatchObject({ errors: [{ field }] });
      });
    },
  );

  describe('GET receipt-triage/history', () => {
    it('answers a receipt’s decisions, the newest first', async () => {
      await decided('set-aside', { reason: 'بابت خرید مس از مشتری است' });
      await decided('to-sales', { version: 1, receipt: CHEQUE });
      await decided(
        'to-sales',
        { version: 2, reason: 'واریز بابت فروش بود' },
        Role.SystemAdmin,
      );

      const response = await read('receipt-triage/history', {
        detailCode: PARS.detailCode,
        receipt: DEPOSIT,
      });

      expect(response.status).toBe(200);
      expect(response.body).toEqual([
        {
          by: testUsernameOf(Role.SystemAdmin),
          at: '2026-12-16T06:30:00.000Z',
          kind: 'to-sales',
          reason: 'واریز بابت فروش بود',
        },
        {
          by: testUsernameOf(Role.Treasurer),
          at: '2026-12-16T06:30:00.000Z',
          kind: 'set-aside',
          reason: 'بابت خرید مس از مشتری است',
        },
      ]);
    });

    it.each([
      ['with no decision', PARS.detailCode, OTHER_CHEQUE],
      ['of a customer with no account', PANAHANDEH.detailCode, 'rcp-550-1'],
    ])('answers none for a receipt %s', async (_, detailCode, receipt) => {
      await decided('to-sales');

      const response = await read('receipt-triage/history', {
        detailCode,
        receipt,
      });

      expect([response.status, response.body]).toEqual([200, []]);
    });

    it.each([
      ['detailCode', { receipt: DEPOSIT }],
      ['receipt', { detailCode: PARS.detailCode }],
    ])('refuses a request with no %s', async (field, query) => {
      const response = await read('receipt-triage/history', query);

      expect(answerOf(response)).toEqual(problem(400, 'validation-error'));
      expect(response.body).toMatchObject({ errors: [{ field }] });
    });
  });

  describe('who reaches it', () => {
    it.each(OTHER_ROLES)('refuses every route to the %s', async (role) => {
      const receipt = { detailCode: PARS.detailCode, receipt: DEPOSIT };
      const answers = [
        await read('receipt-triage', {}, role),
        await read('receipt-triage/history', receipt, role),
        await decide('to-sales', {}, role),
        await decide('set-aside', { reason: 'واریز وام شریک است' }, role),
      ];

      expect(answers.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
      expect(accounts.saves).toBe(0);
    });

    it('asks for a sign-in', async () => {
      const response = await request(sut.app.getHttpServer()).get(
        '/api/finance/receipt-triage',
      );

      expect(response.status).toBe(401);
    });

    it.each(['customer-accounts', 'cheques'])(
      'keeps the treasurer from sales’ %s',
      async (path) => {
        const response = await read(path);

        expect(response.status).toBe(403);
      },
    );
  });
});
