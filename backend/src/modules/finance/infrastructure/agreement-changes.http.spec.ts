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

// Area 7b's routes over HTTP (the plan's pinned contract), every record in
// memory: 1405090801 of 100,000,000 with the BRD's terms, 20,000,000 of its
// prepayment of 30,000,000 paid by receipt 520, and the same customer's newer
// 1405100501 and 1405100502.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const CODE = '02/1/002';
const CUSTOMER = { detailCode: CODE, name: 'الکتریک پارس' };
const OLD = 'in-memory-1';
const NEW = 'in-memory-2';
const THIRD = 'in-memory-3';
const OTHERS = 'in-memory-4';
const ANY_ID: unknown = expect.any(String);
const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);
const REASON = 'تغییر سایز کابل';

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

const PROFORMAS = [
  {
    series: 20,
    number: '1405090801',
    date: '2026-11-29',
    validUntil: '2026-12-11',
    customer: CUSTOMER,
    finalAmount: 100_000_000,
  },
  {
    series: 20,
    number: '1405100501',
    date: '2026-12-06',
    validUntil: null,
    customer: CUSTOMER,
    finalAmount: 80_000_000,
  },
  {
    series: 20,
    number: '1405100502',
    date: '2026-12-06',
    validUntil: null,
    customer: CUSTOMER,
    finalAmount: 20_000_000,
  },
  {
    series: 20,
    number: '1405100503',
    date: '2026-12-06',
    validUntil: null,
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 20_000_000,
  },
];

const RECEIPT_520 = {
  voucherNumber: '520',
  date: '2026-12-05',
  customer: CUSTOMER,
  description: 'واریز به ملی 6007',
  amount: 20_000_000,
};

const INVOICE_10347 = {
  number: '10347',
  date: '2026-12-05',
  customer: CUSTOMER,
  totalAmount: 20_000_000,
  lines: [{ proformaNumber: '1405090801', amount: 20_000_000 }],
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
  status: string;
  allowedMoves: string[];
  endings: { void: unknown; close: unknown };
  link: { holderVersion: number } | null;
  linkedFrom: unknown[];
  obligations: { id: string; termTitle: string }[];
  history: { move: string; linkedProforma: unknown }[];
}

interface Proposal {
  version: number;
  invoice: { amountForProforma: number };
  firm: { termPosition: number; amount: number; dueDate: string }[];
  shrinks: { obligationId: string; shrink: number; remainderDueDate: string }[];
}

interface Account {
  version: number;
  creditBalance: number;
  obligations: object[];
  history: { action: string; amount: number; proforma: unknown }[];
}

/** 1405100501 replacing the old one, 20,000,000 of it paid. */
const replacing = (overrides: object = {}) => ({
  kind: 'replacement',
  targetReference: OLD,
  expectedVersion: 0,
  expectedTargetStatus: 'approved',
  expectedToCredit: 20_000_000,
  reason: REASON,
  ...overrides,
});

describe('changes of agreement over HTTP (area 7b)', () => {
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
    await seed('proformas', { proformas: PROFORMAS });
    await seed('receipts', { receipts: [RECEIPT_520], cheques: [] });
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

  const detail = (reference = OLD) => read<Detail>(`proformas/${reference}`);
  const account = () => read<Account>('customer-account', { detailCode: CODE });

  async function approveWithBrdTerms() {
    const at = `proformas/${OLD}`;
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

  async function prepaymentId(): Promise<string> {
    const { obligations } = await detail();
    return obligations.find(({ termTitle }) => termTitle === 'پیش‌پرداخت')!.id;
  }

  async function pay(receiptReference = 'rcp-520-1', amount = 20_000_000) {
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CODE), receiptReference),
    );
    await saved('customer-account/allocations', {
      detailCode: CODE,
      expectedVersion: 1,
      receiptReference,
      rows: [
        { proformaReference: OLD, obligationId: await prepaymentId(), amount },
      ],
    });
  }

  async function convert() {
    await seed('invoices', { invoices: [INVOICE_10347] });
    const at = `proformas/${OLD}/invoices/inv-10347`;
    const shown = await read<Proposal>(`${at}/conversion-proposal`);
    await saved(`${at}/conversion`, {
      expectedVersion: shown.version,
      expectedInvoiceAmount: shown.invoice.amountForProforma,
      firm: shown.firm.map(({ termPosition, amount, dueDate }) => ({
        termPosition,
        amount,
        dueDate,
      })),
      shrinks: shown.shrinks.map(
        ({ obligationId, shrink, remainderDueDate }) => ({
          obligationId,
          shrink,
          remainderDueDate,
        }),
      ),
    });
  }

  describe('voiding, closing and reopening', () => {
    it('voids a paid one with the amounts its page showed, its payments back as credit', async () => {
      await pay();
      const row = { obligationId: await prepaymentId(), title: 'پیش‌پرداخت' };
      const before = await detail();

      await saved(`proformas/${OLD}/voiding`, {
        expectedStatus: 'approved',
        reason: 'انصراف مشتری',
        expectedToCredit: 20_000_000,
        expectedReleased: 0,
      });

      expect(before.allowedMoves).toEqual(['void', 'close']);
      expect(before.endings).toEqual({
        void: {
          blockedBy: null,
          released: 0,
          toCredit: 20_000_000,
          rows: [{ ...row, released: 0, toCredit: 20_000_000 }],
        },
        close: {
          blockedBy: null,
          released: 30_000_000,
          toCredit: 20_000_000,
          rows: [{ ...row, released: 30_000_000, toCredit: 20_000_000 }],
        },
      });
      expect(await detail()).toMatchObject({
        status: 'void',
        endings: { void: null, close: null },
      });
      expect(await account()).toMatchObject({
        version: 3,
        creditBalance: 20_000_000,
      });
    });

    it('closes one with a converted invoice, shows the release on both pages, and owes it again once reopened', async () => {
      await pay();
      await convert();
      const obligationId = await prepaymentId();

      await saved(`proformas/${OLD}/closure`, {
        expectedStatus: 'approved',
        reason: 'تحویل کامل',
        expectedToCredit: 14_000_000,
        expectedReleased: 24_000_000,
      });

      const amounts = {
        amount: 30_000_000,
        settled: 6_000_000,
        released: 24_000_000,
        stillOwed: 0,
      };
      const closed = await account();
      const page = await detail();
      expect(page.obligations).toContainEqual(
        expect.objectContaining({ id: obligationId, ...amounts }),
      );
      expect(closed.obligations).toContainEqual(
        expect.objectContaining({ obligationId, ...amounts }),
      );
      const proforma = { reference: OLD, number: '1405090801' };
      expect(
        closed.history
          .slice(0, 5)
          .map((entry) => [entry.action, entry.amount, entry.proforma]),
      ).toEqual([
        ['free-proforma', 24_000_000, proforma],
        ['move-to-credit', 14_000_000, null],
        ['allocate', 6_000_000, null],
        ['undo-allocation', 20_000_000, null],
        ['free-proforma', 14_000_000, proforma],
      ]);

      await saved(`proformas/${OLD}/reopening`, {
        expectedStatus: 'closed',
        reason: 'ادامه سفارش',
      });

      const reopened = await account();
      expect(reopened.creditBalance).toBe(14_000_000);
      expect(reopened.obligations).toContainEqual(
        expect.objectContaining({
          obligationId,
          settled: 6_000_000,
          released: 0,
          stillOwed: 24_000_000,
        }),
      );
      expect(reopened.history[0]).toMatchObject({
        action: 'undo-release',
        amount: 24_000_000,
        proforma,
      });
    });

    it('counts a forecast as released nothing: null', async () => {
      const { obligations } = await detail();

      expect(obligations).toContainEqual(
        expect.objectContaining({
          kind: 'forecast',
          settled: null,
          released: null,
          stillOwed: null,
        }),
      );
    });

    it.each(['voiding', 'closure'])(
      'answers 409 proforma-ending-changed to a %s without the amounts',
      async (path) => {
        await pay();

        const response = await send(`proformas/${OLD}/${path}`, {
          expectedStatus: 'approved',
          reason: REASON,
        });

        expect(response.status).toBe(409);
        expect(response.body).toEqual(
          problem(
            'proforma-ending-changed',
            409,
            'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.',
          ),
        );
      },
    );

    it('is refused while Nosa links an unconverted invoice', async () => {
      await seed('invoices', { invoices: [INVOICE_10347] });

      const response = await send(`proformas/${OLD}/closure`, {
        expectedStatus: 'approved',
        reason: REASON,
      });

      expect(response.body).toEqual(
        problem(
          'proforma-has-unconverted-invoices',
          409,
          'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
        ),
      );
    });

    it('is refused while a cheque it would free is bounced', async () => {
      const cheque = {
        voucherNumber: '530',
        number: '594227',
        bank: null,
        dueDate: '2026-12-05',
        detailCode: CODE,
        amount: 7_000_000,
      };
      const receipts = [
        { ...RECEIPT_520, voucherNumber: '530', amount: 7_000_000 },
      ];
      await seed('receipts', { receipts, cheques: [cheque] });
      await pay('chq-530-594227', 7_000_000);
      await seed('receipts', {
        receipts,
        cheques: [
          { ...cheque, moves: [{ to: 'bounced', date: '2026-12-06' }] },
        ],
      });

      const response = await send(`proformas/${OLD}/voiding`, {
        expectedStatus: 'approved',
        reason: REASON,
        expectedToCredit: 7_000_000,
      });

      expect(response.body).toEqual(
        problem(
          'proforma-cheque-bounced',
          409,
          'چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.',
        ),
      );
    });

    it('is refused a close that releases something of a pro-forma with no customer', async () => {
      await seed('proformas', {
        proformas: [{ ...PROFORMAS[0], customer: null }],
      });

      const response = await send(`proformas/${OLD}/closure`, {
        expectedStatus: 'approved',
        reason: REASON,
        expectedReleased: 30_000_000,
      });

      expect(response.body).toEqual(
        problem(
          'proforma-without-detail-code',
          409,
          'این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.',
        ),
      );
    });

    it.each([
      { expectedToCredit: -1 },
      { expectedToCredit: 1.5 },
      { expectedReleased: '5' },
      { expectedReleased: null },
      { released: 5 },
    ])('answers 400 validation-error to %j', async (extra) => {
      const response = await send(`proformas/${OLD}/voiding`, {
        expectedStatus: 'approved',
        reason: REASON,
        ...extra,
      });

      expect(response.body).toEqual(problem('validation-error', 400));
    });

    it('takes no amounts for a step back or a reopening', async () => {
      const response = await send(`proformas/${OLD}/step-back`, {
        expectedStatus: 'approved',
        reason: REASON,
        expectedToCredit: 0,
      });

      expect(response.body).toEqual(problem('validation-error', 400));
    });
  });

  describe('links', () => {
    it('replaces the old one: void, its money freed, and both pages naming the other', async () => {
      await pay();

      await saved(`proformas/${NEW}/link`, replacing());

      const link = {
        kind: 'replacement',
        holder: NEW,
        holderVersion: 1,
        reason: REASON,
        by: ANY_ID,
        at: NOW.toISOString(),
      };
      const old = await detail();
      const next = await detail(NEW);
      expect(old).toMatchObject({
        status: 'void',
        allowedMoves: [],
        link: null,
        canLink: false,
        termsProposal: null,
      });
      expect(old.linkedFrom).toEqual([
        {
          ...link,
          reference: NEW,
          number: '1405100501',
          status: 'awaiting',
        },
      ]);
      expect(old.history[0]).toMatchObject({
        move: 'void',
        reason: REASON,
        linkedProforma: { reference: NEW, number: '1405100501' },
      });
      expect(next).toMatchObject({
        version: 1,
        status: 'awaiting',
        canLink: false,
        linkedFrom: [],
      });
      expect(next.link).toEqual({
        ...link,
        reference: OLD,
        number: '1405090801',
        status: 'void',
      });
      expect(next.history).toEqual([
        expect.objectContaining({
          move: 'link-replacement',
          reason: REASON,
          linkedProforma: { reference: OLD, number: '1405090801' },
        }),
      ]);
      expect(await account()).toMatchObject({ creditBalance: 20_000_000 });
    });

    it('proposes an add-on’s terms from its original’s', async () => {
      await saved(`proformas/${THIRD}/link`, {
        kind: 'add-on',
        targetReference: OLD,
        expectedVersion: 0,
        expectedTargetStatus: 'approved',
      });

      const term = {
        prepayment: false,
        amountKind: 'fixed',
        methods: ['cheque'],
        dueBasis: 'after-invoice',
        dueDate: null,
        deliveryNumber: null,
      };
      expect(await detail(THIRD)).toMatchObject({
        link: { kind: 'add-on', reason: null },
        history: [{ move: 'link-add-on', reason: null }],
        termsProposal: {
          fromNumber: '1405090801',
          terms: [
            {
              ...term,
              prepayment: true,
              amount: 6_000_000,
              methods: ['cash'],
              dueBasis: 'after-approval',
              dueDays: 3,
            },
            { ...term, amount: 7_000_000, dueDays: 30 },
            { ...term, amountKind: 'remainder', amount: null, dueDays: 60 },
          ],
        },
      });
      expect(await detail()).toMatchObject({
        status: 'approved',
        linkedFrom: [{ kind: 'add-on', reference: THIRD }],
      });
    });

    it('removes a link once Nosa no longer holds the new one, and the old one is then reopened', async () => {
      await saved(
        `proformas/${NEW}/link`,
        replacing({ expectedToCredit: undefined }),
      );
      await seed('proformas', { proformas: [PROFORMAS[0]] });
      const { linkedFrom } = await detail();
      const replaced = await send(`proformas/${OLD}/reopening`, {
        expectedStatus: 'void',
        reason: '',
      });

      await saved(`proformas/${NEW}/link-removal`, {
        expectedVersion: 1,
        reason: 'اشتباه در ثبت',
      });
      await saved(`proformas/${OLD}/reopening`, {
        expectedStatus: 'void',
        reason: 'ادامه سفارش',
      });

      expect(linkedFrom).toMatchObject([
        { reference: NEW, number: null, holder: NEW, holderVersion: 1 },
      ]);
      expect(replaced.body).toEqual(
        problem(
          'proforma-replaced',
          409,
          'این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.',
        ),
      );
      expect(await detail()).toMatchObject({
        status: 'approved',
        linkedFrom: [],
      });
    });

    it('lists what a new one may be linked to', async () => {
      await pay();

      const body = await read<{ items: unknown[] }>(
        `proformas/${NEW}/link-candidates`,
      );

      expect(body).toEqual({
        items: [
          {
            reference: THIRD,
            number: '1405100502',
            date: '2026-12-06',
            finalAmount: 20_000_000,
            status: 'awaiting',
            replacement: {
              endsAs: 'void',
              ending: { blockedBy: null, released: 0, toCredit: 0, rows: [] },
              refusal: null,
            },
            addOn: { refusal: null },
          },
          {
            reference: OLD,
            number: '1405090801',
            date: '2026-11-29',
            finalAmount: 100_000_000,
            status: 'approved',
            replacement: {
              endsAs: 'void',
              ending: {
                blockedBy: null,
                released: 0,
                toCredit: 20_000_000,
                rows: [
                  {
                    obligationId: await prepaymentId(),
                    title: 'پیش‌پرداخت',
                    released: 0,
                    toCredit: 20_000_000,
                  },
                ],
              },
              refusal: null,
            },
            addOn: { refusal: null },
          },
        ],
      });
    });

    it.each([
      [
        { targetReference: 'in-memory-99' },
        problem('linked-proforma-not-found', 404, 'پیش‌فاکتور قبلی یافت نشد.'),
      ],
      [
        { targetReference: OTHERS },
        problem(
          'linked-proforma-of-another-customer',
          409,
          'پیش‌فاکتور قبلی برای مشتری دیگری است.',
        ),
      ],
      [{ expectedVersion: 1 }, problem('proforma-changed', 409)],
      [
        { expectedTargetStatus: 'awaiting' },
        problem('proforma-status-changed', 409),
      ],
      [
        { targetReference: NEW, expectedTargetStatus: 'awaiting' },
        problem(
          'proforma-link-circular',
          409,
          'این دو پیش‌فاکتور از قبل به هم پیوند دارند.',
        ),
      ],
      [{ reason: ' ' }, problem('proforma-move-reason-required', 400)],
      [{ expectedToCredit: 1 }, problem('proforma-ending-changed', 409)],
      [{ kind: 'copy' }, problem('validation-error', 400)],
      [{ targetReference: '' }, problem('validation-error', 400)],
      [{ expectedVersion: undefined }, problem('validation-error', 400)],
      [{ expectedReleased: -1 }, problem('validation-error', 400)],
    ])('refuses a link of %j', async (overrides, expected) => {
      const response = await send(
        `proformas/${NEW}/link`,
        replacing(overrides),
      );

      expect(response.body).toEqual(expected);
      expect(await detail(NEW)).toMatchObject({ version: 0, link: null });
    });

    it('refuses a second link, a second replacement, an add-on to a void one, and a link of a void one', async () => {
      await saved(`proformas/${NEW}/link`, replacing({ expectedToCredit: 0 }));
      const ended = { expectedTargetStatus: 'void', expectedToCredit: 0 };

      const bodies: unknown[] = [];
      for (const [holder, body] of [
        [NEW, replacing({ ...ended, expectedVersion: 1 })],
        [THIRD, replacing(ended)],
        [THIRD, replacing({ ...ended, kind: 'add-on' })],
        [OLD, replacing({ expectedVersion: 4, targetReference: THIRD })],
      ] as const) {
        const response = await send(`proformas/${holder}/link`, body);
        bodies.push(response.body);
      }

      expect(bodies).toEqual([
        problem(
          'proforma-already-linked',
          409,
          'این پیش‌فاکتور پیوند دیگری دارد؛ ابتدا آن را حذف کنید.',
        ),
        problem(
          'proforma-already-replaced',
          409,
          'پیش‌فاکتور قبلی از پیش جایگزین شده است.',
        ),
        problem(
          'proforma-void',
          409,
          'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.',
        ),
        problem(
          'proforma-not-linkable',
          409,
          'برای پیش‌فاکتور باطل، مختومه یا بدون مشتری پیوند ثبت نمی شود.',
        ),
      ]);
    });

    it('refuses the removal of no link, of another version, and without a reason', async () => {
      await saved(`proformas/${NEW}/link`, replacing({ expectedToCredit: 0 }));

      const bodies: unknown[] = [];
      for (const [holder, body] of [
        [OLD, { expectedVersion: 0 }],
        [NEW, { expectedVersion: 0 }],
        [NEW, { expectedVersion: 1 }],
      ] as const) {
        const response = await send(`proformas/${holder}/link-removal`, body);
        bodies.push(response.body);
      }

      expect(bodies).toEqual([
        problem('proforma-link-not-found', 404, 'این پیوند یافت نشد.'),
        problem('proforma-changed', 409),
        problem('proforma-move-reason-required', 400),
      ]);
    });
  });

  describe('who may, and when Nosa is away', () => {
    const WRITES = ['link', 'link-removal'];

    it.each(NON_FINANCE_ROLES)('is forbidden to the %s', async (role) => {
      const candidates = await request(sut.app.getHttpServer())
        .get(`/api/finance/proformas/${NEW}/link-candidates`)
        .set('Authorization', await sut.bearerFor(role));
      const writes = await Promise.all(
        WRITES.map((path) => send(`proformas/${NEW}/${path}`, {}, role)),
      );

      expect(
        [candidates, ...writes].map((response) => response.status),
      ).toEqual([403, 403, 403]);
    });

    it('asks for a sign-in', async () => {
      const server = sut.app.getHttpServer();
      const candidates = await request(server).get(
        `/api/finance/proformas/${NEW}/link-candidates`,
      );
      const writes = await Promise.all(
        WRITES.map((path) =>
          request(server).post(`/api/finance/proformas/${NEW}/${path}`),
        ),
      );

      expect(
        [candidates, ...writes].map((response) => response.status),
      ).toEqual([401, 401, 401]);
    });

    it('answers 503 when the sales data cannot be read', async () => {
      const source = sut.app.get(InMemorySalesDocuments);
      const away = SalesDataUnavailable.because('connection refused');
      jest.spyOn(source, 'proformaByReference').mockRejectedValue(away);
      jest.spyOn(source, 'proformasSince').mockRejectedValue(away);

      const candidates = await request(sut.app.getHttpServer())
        .get(`/api/finance/proformas/${NEW}/link-candidates`)
        .set('Authorization', await sut.bearerFor(Role.SalesManager));
      const linking = await send(`proformas/${NEW}/link`, replacing());
      const voiding = await send(`proformas/${OLD}/voiding`, {
        expectedStatus: 'approved',
        reason: REASON,
      });

      for (const response of [candidates, linking, voiding]) {
        expect(response.status).toBe(503);
        expect(response.body).toEqual(problem('sales-data-unavailable', 503));
      }
    });
  });
});
