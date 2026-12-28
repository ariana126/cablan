import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import {
  allocatedToSales,
  deposit,
} from '@finance/application/support/account-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import {
  INVOICE_CUSTOMER,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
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

// Area 4's routes over HTTP (the plan's pinned contract), every record in
// memory: no database here. The Gherkin's example: الکتریک پارس (02/1/002)
// with pro-forma 1405090801 approved on 2026-12-03 — a firm prepayment of
// 30,000,000 three days after — and its deposit of 30,000,000 in voucher 520.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const CODE = '02/1/002';
const REF = 'in-memory-1';
const RECEIPT = 'rcp-520-1';

const ELECTRIC_PARS = {
  series: 20,
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: CODE, name: 'الکتریک پارس' },
  finalAmount: 100_000_000,
};

const PREPAYMENT_ONLY = [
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
    amountKind: 'remainder',
    amount: null,
    methods: ['cheque'],
    dueBasis: 'after-approval',
    dueDate: null,
    dueDays: 60,
    deliveryNumber: null,
  },
];

const DEPOSIT = {
  voucherNumber: '520',
  date: '2026-12-05',
  customer: { detailCode: CODE, name: 'الکتریک پارس' },
  description: 'واریز به ملی 6007',
  amount: 30_000_000,
};

/** The deposit's prepayment as a settlement names it. */
const PREPAYMENT_REF: unknown = expect.objectContaining({
  proformaReference: REF,
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  opening: false,
  openingDueDate: null,
  title: 'پیش‌پرداخت',
});
/** The deposit as a reference to it reads. */
const DEPOSIT_LABELLED: unknown = expect.objectContaining({
  label: 'دریافت سند 520',
});

/** An opening obligation as the page shows it with nothing paid. */
function unpaidOpening(amount: number, dueDate: string) {
  return {
    opening: true,
    openingDueDate: dueDate,
    title: 'تعهد اولیه',
    proformaReference: null,
    proformaNumber: null,
    invoiceReference: null,
    invoiceNumber: null,
    amount,
    dueDate,
    methods: [],
    settled: 0,
    stillOwed: amount,
  };
}

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

interface Obligation {
  id: string;
  kind: string;
  settled: number | null;
  stillOwed: number | null;
  settlements: Record<string, unknown>[];
}

interface Account {
  version: number;
  creditBalance: number;
  unallocated: number;
  firmOutstanding: number;
  flags: string[];
  receipts: Record<string, unknown>[];
  obligations: Record<string, unknown>[];
  statement: Record<string, unknown>;
  settlements: { id: string; kind: string }[];
  history: Record<string, unknown>[];
}

describe('customer accounts over HTTP (area 4)', () => {
  let sut: SignedInTestApp;
  let accounts: InMemoryCustomerAccountRepository;
  let agreements: InMemoryInvoiceAgreementRepository;

  beforeEach(async () => {
    const finance: DynamicModule = FinanceModule.register(TEST_STACK);
    const statuses = new InMemoryProformaStatusRepository();
    accounts = new InMemoryCustomerAccountRepository();
    // The treasurer's decisions before each test: version 2.
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CODE), RECEIPT, 'chq-530-594227'),
    );
    agreements = new InMemoryInvoiceAgreementRepository();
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
    await seed('/api/testing/finance/proformas', {
      proformas: [ELECTRIC_PARS],
    });
    await seed('/api/testing/finance/receipts', {
      receipts: [DEPOSIT],
      cheques: [],
    });
    await approveWithPrepayment();
  });

  afterEach(async () => {
    await sut.app.close();
  });

  async function seed(path: string, body: object) {
    await request(sut.app.getHttpServer()).post(path).send(body).expect(204);
  }

  async function send(path: string, body: object, role = Role.SalesAccountant) {
    return request(sut.app.getHttpServer())
      .post(`/api/finance/${path}`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  async function saved(path: string, body: object, role?: Role) {
    const response = await send(path, body, role);
    expect([response.status, response.body]).toEqual([204, {}]);
  }

  async function approveWithPrepayment() {
    await request(sut.app.getHttpServer())
      .put(`/api/finance/proformas/${REF}/settlement-terms`)
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send({ expectedVersion: 0, terms: PREPAYMENT_ONLY })
      .expect(204);
    await saved(`proformas/${REF}/approval`, {
      expectedStatus: 'awaiting',
      approvalDate: '2026-12-03',
    });
  }

  async function account(role = Role.SalesManager): Promise<Account> {
    const response = await request(sut.app.getHttpServer())
      .get('/api/finance/customer-account')
      .query({ detailCode: CODE })
      .set('Authorization', await sut.bearerFor(role));
    expect(response.status).toBe(200);
    return response.body as Account;
  }

  async function obligations(): Promise<Obligation[]> {
    const response = await request(sut.app.getHttpServer())
      .get(`/api/finance/proformas/${REF}`)
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    expect(response.status).toBe(200);
    return (response.body as { obligations: Obligation[] }).obligations;
  }

  async function prepaymentId(): Promise<string> {
    const shown = await obligations();
    return shown.find((each) => each.kind === 'firm')!.id;
  }

  async function allocate(amount: number, expectedVersion = 2) {
    return send('customer-account/allocations', {
      detailCode: CODE,
      expectedVersion,
      receiptReference: RECEIPT,
      rows: [
        { proformaReference: REF, obligationId: await prepaymentId(), amount },
      ],
    });
  }

  /** Cheque 594227 of 8,000,000 in voucher 530 beside the deposit, after `moves`. */
  async function chequeAfter(moves?: { to: string; date: string }[]) {
    await seed('/api/testing/finance/receipts', {
      receipts: [
        DEPOSIT,
        {
          ...DEPOSIT,
          voucherNumber: '530',
          description: 'دریافت چک',
          amount: 8_000_000,
        },
      ],
      cheques: [
        {
          voucherNumber: '530',
          number: '594227',
          bank: null,
          dueDate: '2026-12-19',
          detailCode: CODE,
          amount: 8_000_000,
          ...(moves === undefined ? {} : { moves }),
        },
      ],
    });
  }

  async function prepaymentSettled() {
    const [firm] = await obligations();
    return firm.settled;
  }

  async function proformaFlagsShown() {
    const server = sut.app.getHttpServer();
    const bearer = await sut.bearerFor(Role.SalesManager);
    const list = await request(server)
      .get('/api/finance/proformas')
      .set('Authorization', bearer);
    const page = await request(server)
      .get(`/api/finance/proformas/${REF}`)
      .set('Authorization', bearer);
    return [
      (list.body as { items: { flags: string[] }[] }).items[0].flags,
      (page.body as { flags: string[] }).flags,
    ];
  }

  it('lists the customer of a pro-forma or a receipt, with its totals and flags', async () => {
    const response = await request(sut.app.getHttpServer())
      .get('/api/finance/customer-accounts')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        {
          detailCode: CODE,
          name: 'الکتریک پارس',
          unallocated: 30_000_000,
          creditBalance: 0,
          firmOutstanding: 30_000_000,
          flags: ['unallocated-receipt'],
        },
      ],
    });
  });

  it('allocates a receipt, then shows it on the account and on the pro-forma’s obligation', async () => {
    const allocated = await allocate(13_000_000);
    expect(allocated.status).toBe(204);

    const shown = await account();
    expect(shown).toEqual(
      expect.objectContaining({
        detailCode: CODE,
        version: 3,
        openingCredit: 0,
        creditBalance: 0,
        unallocated: 17_000_000,
        firmOutstanding: 17_000_000,
      }),
    );
    expect(shown.receipts).toEqual([
      {
        reference: RECEIPT,
        kind: 'cash',
        inNosa: true,
        date: '2026-12-05',
        voucherNumber: '520',
        description: 'واریز به ملی 6007',
        cheque: null,
        amount: 30_000_000,
        allocated: 13_000_000,
        toCredit: 0,
        unallocated: 17_000_000,
        flags: [],
        canAllocate: true,
        canMoveToCredit: true,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      },
    ]);
    expect(shown.settlements).toEqual([
      expect.objectContaining({
        kind: 'allocation',
        amount: 13_000_000,
        at: NOW.toISOString(),
        by: 'user sales_accountant',
        receipt: {
          reference: RECEIPT,
          label: 'دریافت سند 520',
          description: 'واریز به ملی 6007',
          inNosa: true,
        },
        obligation: PREPAYMENT_REF,
      }),
    ]);
    expect(shown.history).toEqual([
      expect.objectContaining({
        action: 'allocate',
        amount: 13_000_000,
        reason: null,
      }),
    ]);
    const [firm, forecast] = await obligations();
    expect(firm).toEqual(
      expect.objectContaining({
        settled: 13_000_000,
        released: 0,
        stillOwed: 17_000_000,
        settlements: [
          expect.objectContaining({
            kind: 'allocation',
            amount: 13_000_000,
            accountDetailCode: CODE,
            receipt: DEPOSIT_LABELLED,
          }),
        ],
      }),
    );
    expect(forecast).toEqual(
      expect.objectContaining({
        settled: null,
        released: null,
        stillOwed: null,
        settlements: [],
      }),
    );
  });

  it('states every obligation, firm and forecast, with its state and the totals (area 8)', async () => {
    await saved('customer-account/allocations', {
      detailCode: CODE,
      expectedVersion: 2,
      receiptReference: RECEIPT,
      rows: [
        {
          proformaReference: REF,
          obligationId: await prepaymentId(),
          amount: 13_000_000,
        },
      ],
    });
    await seed('/api/testing/finance/invoices', {
      invoices: [
        {
          number: '10800',
          date: '2026-12-04',
          totalAmount: 10_000_000,
          customer: { detailCode: CODE, name: 'الکتریک پارس' },
          lines: [],
        },
      ],
    });

    const { statement, obligations: firm } = await account();

    const row = {
      proformaReference: REF,
      proformaNumber: '1405090801',
      invoiceReference: null,
      invoiceNumber: null,
      opening: false,
      openingDueDate: null,
      obligationId: expect.any(String) as unknown,
      released: 0,
      counted: true,
    };
    expect(statement).toEqual({
      rows: [
        {
          ...row,
          title: 'پیش‌پرداخت',
          kind: 'firm',
          amount: 30_000_000,
          dueDate: '2026-12-06',
          methods: ['cash'],
          settled: 13_000_000,
          stillOwed: 17_000_000,
          state: 'overdue',
        },
        {
          ...row,
          title: 'قسط 1',
          kind: 'forecast',
          amount: 70_000_000,
          dueDate: '2027-02-01',
          methods: ['cheque'],
          settled: 0,
          stillOwed: 70_000_000,
          state: 'open',
        },
      ],
      firm: {
        amount: 30_000_000,
        settled: 13_000_000,
        released: 0,
        stillOwed: 17_000_000,
        overdue: 17_000_000,
      },
      forecast: {
        amount: 70_000_000,
        settled: 0,
        released: 0,
        stillOwed: 70_000_000,
        overdue: 0,
      },
      invoicesWithoutTerms: { count: 1, amount: 10_000_000 },
    });
    expect(firm).toHaveLength(1);
    expect(firm[0]).not.toHaveProperty('state');
  });

  it('refuses a stale version as customer-account-changed', async () => {
    await allocate(1_000_000);

    const response = await allocate(1_000_000, 0);

    expect(response.status).toBe(409);
    expect(response.body).toEqual(
      problem(
        'customer-account-changed',
        409,
        'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
      ),
    );
  });

  it('refuses an amount of 0 as settlement-amount-zero, not a validation error', async () => {
    const response = await allocate(0);

    expect(response.body).toEqual(
      problem('settlement-amount-zero', 400, 'مبلغ باید بیشتر از صفر باشد.'),
    );
  });

  it('refuses more than the obligation still owes', async () => {
    await seed('/api/testing/finance/receipts', {
      receipts: [{ ...DEPOSIT, amount: 40_000_000 }],
      cheques: [],
    });

    const response = await allocate(30_000_001);

    expect(response.body).toEqual(
      problem(
        'obligation-amount-exceeded',
        400,
        'مبلغ بیش از باقی‌مانده این تعهد است.',
      ),
    );
  });

  it('answers a customer finance does not know with customer-account-not-found, on the page and on a write', async () => {
    const page = await request(sut.app.getHttpServer())
      .get('/api/finance/customer-account')
      .query({ detailCode: '02/9/999' })
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    const write = await send('customer-account/credit-moves', {
      detailCode: '02/9/999',
      expectedVersion: 0,
      receiptReference: RECEIPT,
      amount: 1,
    });

    for (const response of [page, write]) {
      expect(response.body).toEqual(
        problem('customer-account-not-found', 404, 'حساب این مشتری یافت نشد.'),
      );
    }
  });

  it('refuses a receipt that is not the customer’s as receipt-not-found', async () => {
    const response = await send('customer-account/credit-moves', {
      detailCode: CODE,
      expectedVersion: 2,
      receiptReference: 'rcp-999-1',
      amount: 1,
    });

    expect(response.body).toEqual(
      problem(
        'receipt-not-found',
        404,
        'این دریافت در حساب این مشتری یافت نشد.',
      ),
    );
  });

  it('moves to credit, spends it, undoes the spend and the move with reasons', async () => {
    await saved('customer-account/credit-moves', {
      detailCode: CODE,
      expectedVersion: 2,
      receiptReference: RECEIPT,
      amount: 12_000_000,
    });
    await saved('customer-account/credit-spends', {
      detailCode: CODE,
      expectedVersion: 3,
      rows: [
        {
          proformaReference: REF,
          obligationId: await prepaymentId(),
          amount: 5_000_000,
        },
      ],
    });
    const spent = await account();
    expect(spent.creditBalance).toBe(7_000_000);
    const move = spent.settlements.find((each) => each.kind === 'credit-move')!;
    const spend = spent.settlements.find(
      (each) => each.kind === 'credit-spend',
    )!;

    const early = await send('customer-account/credit-move-undo', {
      detailCode: CODE,
      expectedVersion: 4,
      creditMoveId: move.id,
      reason: 'اشتباه',
    });
    expect(early.body).toEqual(
      problem(
        'credit-already-spent',
        400,
        'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.',
      ),
    );
    await saved('customer-account/credit-spend-undo', {
      detailCode: CODE,
      expectedVersion: 4,
      creditSpendId: spend.id,
      reason: 'اشتباه',
    });
    await saved('customer-account/credit-move-undo', {
      detailCode: CODE,
      expectedVersion: 5,
      creditMoveId: move.id,
      reason: 'اشتباه',
    });

    const undone = await account();
    expect([undone.version, undone.creditBalance, undone.settlements]).toEqual([
      6,
      0,
      [],
    ]);
  });

  it('refuses an undo without a reason as proforma-move-reason-required, and a reason over 500 characters as a validation error', async () => {
    await allocate(1_000_000);
    const before = await account();
    const [allocation] = before.settlements;

    const missing = await send('customer-account/allocation-undo', {
      detailCode: CODE,
      expectedVersion: 3,
      allocationId: allocation.id,
      reason: ' '.repeat(3),
    });
    const tooLong = await send('customer-account/allocation-undo', {
      detailCode: CODE,
      expectedVersion: 3,
      allocationId: allocation.id,
      reason: 'ب'.repeat(501),
    });

    expect(missing.body).toEqual(
      problem('proforma-move-reason-required', 400, 'دلیل را بنویسید.'),
    );
    expect(tooLong.body).toEqual(problem('validation-error', 400));
  });

  it('shows nothing of a receipt set aside, and refuses to use it as receipt-not-to-sales', async () => {
    const account520 = CustomerAccount.opened(CODE);
    account520.setAsideReceipt(
      0,
      RECEIPT,
      deposit('520', 30_000_000n),
      'پرداخت بابت قرارداد دیگر',
      {
        by: { userId: 'user-9', name: 'خزانه‌دار' },
        at: NOW,
        customerName: null,
      },
    );
    account520.releaseEvents();
    accounts.holds(account520);

    const shown = await account();
    const refused = [
      await allocate(1, 1),
      await send('customer-account/credit-moves', {
        detailCode: CODE,
        expectedVersion: 1,
        receiptReference: RECEIPT,
        amount: 1,
      }),
    ];

    expect(shown).toMatchObject({ receipts: [], unallocated: 0, flags: [] });
    expect(shown.history).toEqual([]);
    for (const response of refused) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'receipt-not-to-sales',
          400,
          'این دریافت به فروش تخصیص نیافته است.',
        ),
      );
    }
  });

  it.each(['set-asides', 'bring-backs'])(
    'gives sales no %s route any more',
    async (route) => {
      const response = await send(`customer-account/${route}`, {
        detailCode: CODE,
        expectedVersion: 2,
        receiptReference: RECEIPT,
        reason: 'دلیل',
      });

      expect(response.status).toBe(404);
    },
  );

  it('refuses a step back of the pro-forma while an obligation is settled, naming it in obligations', async () => {
    await allocate(13_000_000);

    const response = await send(`proformas/${REF}/step-back`, {
      expectedStatus: 'approved',
      reason: 'دلیل',
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual(
      expect.objectContaining({
        type: 'https://my-api-doc.dev/problems/obligation-settled',
        detail: 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
        obligations: ['پیش‌پرداخت'],
      }),
    );
  });

  describe('a cheque that bounces (area 5)', () => {
    const CHEQUE = 'chq-530-594227';
    const BOUNCED = [{ to: 'bounced', date: '2026-12-06' }];

    /** 5,000,000 of the cheque allocated to the prepayment and 3,000,000 moved to credit (version 4), then bounced. */
    async function usedThenBounced() {
      await chequeAfter();
      await saved('customer-account/allocations', {
        ...onCheque(2),
        rows: [
          {
            proformaReference: REF,
            obligationId: await prepaymentId(),
            amount: 5_000_000,
          },
        ],
      });
      await saved('customer-account/credit-moves', {
        ...onCheque(3),
        amount: 3_000_000,
      });
      await chequeAfter(BOUNCED);
    }

    function onCheque(expectedVersion: number) {
      return { detailCode: CODE, expectedVersion, receiptReference: CHEQUE };
    }

    async function chequeShown() {
      const shown = await account();
      return shown.receipts.find((each) => each.reference === CHEQUE);
    }

    it('shows a cheque’s state, and nothing to decide while it is in hand', async () => {
      await chequeAfter();

      expect(await chequeShown()).toEqual(
        expect.objectContaining({
          cheque: {
            number: '594227',
            bank: null,
            dueDate: '2026-12-19',
            state: 'in-hand',
            bouncedOn: null,
          },
          unallocated: 8_000_000,
          canAllocate: true,
          canReturnToUnpaid: false,
          canAwaitCollection: false,
        }),
      );
    });

    it('flags a bounced cheque in use on the account and its pro-forma, its settlements kept', async () => {
      await usedThenBounced();

      expect(await chequeShown()).toEqual(
        expect.objectContaining({
          cheque: expect.objectContaining({
            state: 'bounced',
            bouncedOn: '2026-12-06',
          }) as unknown,
          allocated: 5_000_000,
          toCredit: 3_000_000,
          unallocated: 0,
          flags: ['bounced-cheque'],
          canAllocate: false,
          canMoveToCredit: false,
          canReturnToUnpaid: true,
          canAwaitCollection: true,
        }),
      );
      const shown = await account();
      expect(shown.flags).toEqual(['unallocated-receipt', 'bounced-cheque']);
      expect(await prepaymentSettled()).toBe(5_000_000);
      const [listed, page] = await proformaFlagsShown();
      expect(listed).toContain('bounced-cheque');
      expect(page).toContain('bounced-cheque');
    });

    it('returns it to unpaid: its settlements undone together, each in the history with the reason', async () => {
      await usedThenBounced();

      await saved('customer-account/cheque-returns', {
        ...onCheque(4),
        reason: 'چک برگشت خورد',
      });

      const shown = await account();
      expect([shown.version, shown.creditBalance, shown.settlements]).toEqual([
        5,
        0,
        [],
      ]);
      expect(await prepaymentSettled()).toBe(0);
      expect(
        shown.history
          .slice(0, 3)
          .map((entry) => [entry.action, entry.amount, entry.reason]),
      ).toEqual([
        ['undo-credit-move', 3_000_000, 'چک برگشت خورد'],
        ['undo-allocation', 5_000_000, 'چک برگشت خورد'],
        ['return-cheque', null, 'چک برگشت خورد'],
      ]);
      const again = await send('customer-account/cheque-returns', {
        ...onCheque(5),
        reason: 'دلیل',
      });
      expect(again.body).toEqual(
        problem(
          'bounced-cheque-unused',
          400,
          'از این چک تخصیص یا انتقال به اعتباری فعال نیست.',
        ),
      );
    });

    it('leaves it awaiting collection: the flag changes, once per bounce', async () => {
      await usedThenBounced();

      await saved('customer-account/cheque-waits', {
        ...onCheque(4),
        reason: 'دوباره واگذار می‌شود',
      });

      expect(await chequeShown()).toEqual(
        expect.objectContaining({
          flags: ['bounced-cheque-awaiting'],
          canReturnToUnpaid: true,
          canAwaitCollection: false,
        }),
      );
      expect(await prepaymentSettled()).toBe(5_000_000);
      const again = await send('customer-account/cheque-waits', {
        ...onCheque(5),
        reason: 'دلیل',
      });
      expect(again.status).toBe(400);
      expect(again.body).toEqual(
        problem(
          'cheque-already-awaiting',
          400,
          'این چک پیش‌تر در انتظار وصول ثبت شده است.',
        ),
      );
      await chequeAfter([
        ...BOUNCED,
        { to: 'collection', date: '2026-12-06' },
        { to: 'bounced', date: '2026-12-07' },
      ]);
      expect(await chequeShown()).toEqual(
        expect.objectContaining({
          flags: ['bounced-cheque'],
          canAwaitCollection: true,
        }),
      );
    });

    it.each(['cheque-returns', 'cheque-waits'])(
      'refuses %s of a cheque that did not bounce, without a reason, at a stale version, or of no receipt of the customer',
      async (route) => {
        const path = `customer-account/${route}`;
        await chequeAfter();
        const notBounced = await send(path, { ...onCheque(2), reason: 'دلیل' });
        expect(notBounced.status).toBe(400);
        expect(notBounced.body).toEqual(
          problem('cheque-not-bounced', 400, 'این دریافت چک برگشتی نیست.'),
        );
        await usedThenBounced();

        const unreasoned = await send(path, onCheque(4));
        const stale = await send(path, { ...onCheque(3), reason: 'دلیل' });
        const unknown = await send(path, {
          ...onCheque(4),
          receiptReference: 'chq-9-9',
          reason: 'دلیل',
        });

        expect(unreasoned.body).toEqual(
          problem('proforma-move-reason-required', 400, 'دلیل را بنویسید.'),
        );
        expect(stale.body).toEqual(problem('customer-account-changed', 409));
        expect(unknown.body).toEqual(problem('receipt-not-found', 404));
      },
    );

    it('refuses a return while credit the cheque brought is spent, changing nothing', async () => {
      await usedThenBounced();
      await saved('customer-account/credit-spends', {
        detailCode: CODE,
        expectedVersion: 4,
        rows: [
          {
            proformaReference: REF,
            obligationId: await prepaymentId(),
            amount: 1_000_000,
          },
        ],
      });
      const before = await account();

      const refused = await send('customer-account/cheque-returns', {
        ...onCheque(5),
        reason: 'دلیل',
      });

      expect(refused.status).toBe(400);
      expect(refused.body).toEqual(
        problem(
          'credit-already-spent',
          400,
          'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.',
        ),
      );
      expect(await account()).toEqual(before);
    });

    it('refuses to allocate a bounced cheque or move it to credit as cheque-bounced', async () => {
      await chequeAfter(BOUNCED);

      const refused = [
        await send('customer-account/allocations', {
          ...onCheque(2),
          rows: [
            {
              proformaReference: REF,
              obligationId: await prepaymentId(),
              amount: 1,
            },
          ],
        }),
        await send('customer-account/credit-moves', {
          ...onCheque(2),
          amount: 1,
        }),
      ];

      for (const response of refused) {
        expect(response.status).toBe(400);
        expect(response.body).toEqual(
          problem(
            'cheque-bounced',
            400,
            'این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.',
          ),
        );
      }
    });

    it('lets the three finance roles decide and no other', async () => {
      await usedThenBounced();
      const others = [
        Role.Management,
        Role.FactoryManager,
        Role.QcInspector,
        Role.TechnicalManager,
      ];

      for (const role of others) {
        const returned = await send(
          'customer-account/cheque-returns',
          {},
          role,
        );
        const awaited = await send('customer-account/cheque-waits', {}, role);
        expect([role, returned.status, awaited.status]).toEqual([
          role,
          403,
          403,
        ]);
      }
      await saved(
        'customer-account/cheque-waits',
        { ...onCheque(4), reason: 'دلیل' },
        Role.SalesManager,
      );
      await saved(
        'customer-account/cheque-returns',
        { ...onCheque(5), reason: 'دلیل' },
        Role.SystemAdmin,
      );
    });
  });

  describe('roles', () => {
    it.each([Role.SystemAdmin, Role.SalesAccountant, Role.SalesManager])(
      'lets %s read the list and a page',
      async (role) => {
        const list = await request(sut.app.getHttpServer())
          .get('/api/finance/customer-accounts')
          .set('Authorization', await sut.bearerFor(role));

        expect(list.status).toBe(200);
        const page = await account(role);
        expect(page.version).toBe(2);
      },
    );

    it.each([
      Role.Management,
      Role.FactoryManager,
      Role.QcInspector,
      Role.TechnicalManager,
    ])('refuses %s every customer account route', async (role) => {
      const bearer = await sut.bearerFor(role);
      const server = sut.app.getHttpServer();

      const responses = [
        await request(server)
          .get('/api/finance/customer-accounts')
          .set('Authorization', bearer),
        await request(server)
          .get('/api/finance/customer-account')
          .query({ detailCode: CODE })
          .set('Authorization', bearer),
        await send('customer-account/allocations', {}, role),
        await send('customer-account/opening-credit', {}, role),
      ];

      expect(responses.map((response) => response.status)).toEqual([
        403, 403, 403, 403,
      ]);
    });

    it.each([Role.SalesAccountant, Role.SalesManager])(
      'refuses %s the opening credit — the System Admin’s alone',
      async (role) => {
        const response = await send(
          'customer-account/opening-credit',
          { detailCode: CODE, expectedVersion: 2, amount: 1, reason: 'دلیل' },
          role,
        );

        expect(response.status).toBe(403);
      },
    );

    it('lets the System Admin set the opening credit, never below 0', async () => {
      await saved(
        'customer-account/opening-credit',
        {
          detailCode: CODE,
          expectedVersion: 2,
          amount: 25_000_000,
          reason: 'مانده از دفاتر قبلی',
        },
        Role.SystemAdmin,
      );
      const negative = await send(
        'customer-account/opening-credit',
        { detailCode: CODE, expectedVersion: 3, amount: -1, reason: 'دلیل' },
        Role.SystemAdmin,
      );

      expect(await account()).toEqual(
        expect.objectContaining({
          openingCredit: 25_000_000,
          creditBalance: 25_000_000,
        }),
      );
      expect(negative.body).toEqual(problem('validation-error', 400));
    });
  });

  it('opens for a customer only an invoice without terms names, and takes its opening credit', async () => {
    const { detailCode } = INVOICE_CUSTOMER;
    await seed('/api/testing/finance/invoices', {
      invoices: [
        {
          number: '10800',
          date: '2026-12-24',
          totalAmount: 50_000_000,
          customer: INVOICE_CUSTOMER,
          lines: [],
        },
      ],
    });
    const read = async (path: string, query: object) =>
      request(sut.app.getHttpServer())
        .get(`/api/finance/${path}`)
        .query(query)
        .set('Authorization', await sut.bearerFor(Role.SalesManager));

    const listed = await read('customer-accounts', {});
    const opened = await read('customer-account', { detailCode });
    const unknown = await read('customer-account', { detailCode: '09/9/999' });
    await saved(
      'customer-account/opening-credit',
      { detailCode, expectedVersion: 0, amount: 1_000_000, reason: 'مانده' },
      Role.SystemAdmin,
    );
    const credited = await read('customer-account', { detailCode });

    expect(listed.status).toBe(200);
    expect(JSON.stringify(listed.body)).not.toContain(detailCode);
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({
      name: 'پناهنده',
      version: 0,
      receipts: [],
      obligations: [],
    });
    expect(unknown.status).toBe(404);
    expect(credited.body).toMatchObject({ openingCredit: 1_000_000 });
  });

  describe('an invoice’s own obligations (area 3b)', () => {
    const PANAHANDEH = INVOICE_CUSTOMER.detailCode;
    let instalmentId: string;

    beforeEach(async () => {
      const agreement = invoiceWithTerms();
      agreements.holds(agreement);
      accounts.holds(
        allocatedToSales(CustomerAccount.opened(PANAHANDEH), RECEIPT),
      );
      instalmentId = agreement.obligations()[0].id.asString();
      await seed('/api/testing/finance/invoices', {
        invoices: [
          {
            number: '10800',
            date: '2026-12-24',
            totalAmount: 50_000_000,
            customer: INVOICE_CUSTOMER,
            lines: [],
          },
        ],
      });
      await seed('/api/testing/finance/receipts', {
        receipts: [{ ...DEPOSIT, customer: INVOICE_CUSTOMER }],
        cheques: [],
      });
    });

    const allocation = (row: object) => ({
      detailCode: PANAHANDEH,
      expectedVersion: 1,
      receiptReference: RECEIPT,
      rows: [{ obligationId: instalmentId, amount: 5_000_000, ...row }],
    });

    async function page(): Promise<Account> {
      const response = await request(sut.app.getHttpServer())
        .get('/api/finance/customer-account')
        .query({ detailCode: PANAHANDEH })
        .set('Authorization', await sut.bearerFor(Role.SalesManager));
      expect(response.status).toBe(200);
      return response.body as Account;
    }

    it('are paid by invoiceReference and shown with the invoice’s pair', async () => {
      await saved(
        'customer-account/allocations',
        allocation({ invoiceReference: 'inv-10800' }),
      );

      const shown = await page();
      const ref = {
        proformaReference: null,
        proformaNumber: null,
        invoiceReference: 'inv-10800',
        invoiceNumber: '10800',
        opening: false,
        openingDueDate: null,
        obligationId: instalmentId,
        title: 'قسط 1 فاکتور 10800',
      };
      expect(shown.firmOutstanding).toBe(45_000_000);
      expect(shown.obligations[0]).toMatchObject({
        ...ref,
        settled: 5_000_000,
        released: 0,
        stillOwed: 15_000_000,
      });
      expect(shown.settlements[0]).toMatchObject({ obligation: ref });
      expect(shown.history[0]).toMatchObject({ obligation: ref });
    });

    it.each([
      [
        'both references',
        { proformaReference: REF, invoiceReference: 'inv-1' },
      ],
      ['neither', {}],
      ['nulls', { proformaReference: null, invoiceReference: null }],
      ['an empty invoice reference', { invoiceReference: '' }],
    ])('refuse a row with %s as a validation error', async (_, row) => {
      const response = await send(
        'customer-account/allocations',
        allocation(row),
      );

      expect(response.body).toEqual(problem('validation-error', 400));
    });

    it('take a null beside the reference given', async () => {
      const response = await send(
        'customer-account/allocations',
        allocation({ proformaReference: null, invoiceReference: 'inv-10800' }),
      );

      expect(response.status).toBe(204);
    });

    it('refuse an invoice not in Nosa as sales-invoice-not-found', async () => {
      const response = await send(
        'customer-account/allocations',
        allocation({ invoiceReference: 'inv-9' }),
      );

      expect(response.body).toEqual(
        problem(
          'sales-invoice-not-found',
          404,
          'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.',
        ),
      );
    });

    it('refuse an obligation the invoice lacks with the invoice’s sentence', async () => {
      const response = await send(
        'customer-account/allocations',
        allocation({ invoiceReference: 'inv-10800', obligationId: 'x' }),
      );

      expect(response.body).toEqual(
        problem(
          'obligation-not-found',
          404,
          'این تعهد در این فاکتور یافت نشد.',
        ),
      );
    });

    it('refuse an invoice settled from another account', async () => {
      await saved(
        'customer-account/allocations',
        allocation({ invoiceReference: 'inv-10800' }),
      );
      await seed('/api/testing/finance/invoices', {
        invoices: [
          {
            number: '10800',
            date: '2026-12-24',
            totalAmount: 50_000_000,
            customer: DEPOSIT.customer,
            lines: [],
          },
        ],
      });
      await seed('/api/testing/finance/receipts', {
        receipts: [DEPOSIT],
        cheques: [],
      });

      const response = await send('customer-account/allocations', {
        ...allocation({ invoiceReference: 'inv-10800' }),
        detailCode: CODE,
        expectedVersion: 2,
      });

      expect(response.body).toEqual(
        problem(
          'invoice-settled-from-another-account',
          400,
          'این فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
        ),
      );
    });
  });

  /** The statement's opening rows, as the page shows them. */
  async function openingRows() {
    const shown = await account();
    const rows = shown.statement.rows as {
      opening: boolean;
      obligationId: string;
      stillOwed: number;
    }[];
    return rows.filter((row) => row.opening);
  }

  describe('opening obligations', () => {
    const RECORD = 'customer-account/opening-obligations';
    const UNDO = 'customer-account/opening-obligation-undo';
    const TWO_ROWS = {
      detailCode: CODE,
      expectedVersion: 2,
      rows: [
        { amount: 4_000_000, dueDate: '2027-01-05' },
        { amount: 6_000_000, dueDate: '2027-02-04' },
      ],
      reason: 'بابت حساب قبلی',
    };

    async function recorded() {
      await saved(RECORD, TWO_ROWS, Role.SystemAdmin);
      return openingRows();
    }

    const allocation = (row: object) => ({
      detailCode: CODE,
      expectedVersion: 3,
      receiptReference: RECEIPT,
      rows: [{ amount: 1_000_000, ...row }],
    });

    const undoing = (openingObligationId: string, expectedVersion = 3) => ({
      detailCode: CODE,
      expectedVersion,
      openingObligationId,
      reason: 'مبلغ اشتباه وارد شد',
    });

    it('records each row as a firm obligation behind no document', async () => {
      await recorded();

      const shown = await account();
      const rows = [
        unpaidOpening(4_000_000, '2027-01-05'),
        unpaidOpening(6_000_000, '2027-02-04'),
      ];
      expect(shown.firmOutstanding).toBe(40_000_000);
      expect(shown.obligations).toMatchObject([
        { opening: false, openingDueDate: null, title: 'پیش‌پرداخت' },
        ...rows,
      ]);
      expect(
        (shown.statement.rows as { opening: boolean }[]).filter(
          (each) => each.opening,
        ),
      ).toMatchObject(
        rows.map((each) => ({ ...each, kind: 'firm', counted: true })),
      );
      expect(shown.history.slice(0, 2)).toMatchObject([
        { action: 'record-opening-obligation', amount: 6_000_000 },
        { action: 'record-opening-obligation', amount: 4_000_000 },
      ]);
    });

    it.each([Role.SalesAccountant, Role.SalesManager, Role.Treasurer])(
      'refuses %s recording and undoing one — the System Admin’s alone',
      async (role) => {
        const record = await send(RECORD, TWO_ROWS, role);
        const undo = await send(UNDO, undoing('x'), role);

        expect([record.status, undo.status]).toEqual([403, 403]);
      },
    );

    it.each([
      ['no row', { rows: [] }],
      ['a negative amount', { rows: [{ amount: -1, dueDate: '2027-01-05' }] }],
      ['a fraction', { rows: [{ amount: 1.5, dueDate: '2027-01-05' }] }],
      ['no due date', { rows: [{ amount: 1 }] }],
      [
        'a day no calendar has',
        { rows: [{ amount: 1, dueDate: '2027-02-30' }] },
      ],
    ])('refuses %s as a validation error', async (_, body) => {
      const response = await send(
        RECORD,
        { ...TWO_ROWS, ...body },
        Role.SystemAdmin,
      );

      expect(response.body).toEqual(problem('validation-error', 400));
    });

    it('refuses a blank reason, then an amount of 0', async () => {
      const zero = { rows: [{ amount: 0, dueDate: '2027-01-05' }] };
      const blank = await send(
        RECORD,
        { ...TWO_ROWS, ...zero, reason: ' ' },
        Role.SystemAdmin,
      );
      const nothing = await send(
        RECORD,
        { ...TWO_ROWS, ...zero },
        Role.SystemAdmin,
      );

      expect(blank.body).toEqual(problem('proforma-move-reason-required', 400));
      expect(nothing.body).toEqual(
        problem(
          'opening-obligation-amount-zero',
          400,
          'مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.',
        ),
      );
    });

    it('is settled from a receipt, and then is not undone', async () => {
      const [first] = await recorded();
      await saved(
        'customer-account/allocations',
        allocation({ opening: true, obligationId: first.obligationId }),
      );

      const refused = await send(
        UNDO,
        undoing(first.obligationId, 4),
        Role.SystemAdmin,
      );

      const [paid] = await openingRows();
      expect(paid.stillOwed).toBe(3_000_000);
      const shown = await account();
      expect(shown.settlements[0]).toMatchObject({
        obligation: {
          opening: true,
          openingDueDate: '2027-01-05',
          title: 'تعهد اولیه',
        },
      });
      expect(shown.flags).not.toContain('customer-mismatch');
      expect(refused.body).toEqual(problem('obligation-settled', 409));
    });

    it.each([
      ['a pro-forma too', { opening: true, proformaReference: REF }],
      ['an invoice too', { opening: true, invoiceReference: 'inv-1' }],
      ['nothing', {}],
      ['opening false alone', { opening: false }],
      ['opening that is no boolean', { opening: 'yes' }],
    ])('refuses a settlement row naming %s', async (_, row) => {
      const response = await send(
        'customer-account/allocations',
        allocation({ obligationId: 'x', ...row }),
      );

      expect(response.body).toEqual(problem('validation-error', 400));
    });

    it('takes opening false beside a pro-forma', async () => {
      const response = await send('customer-account/allocations', {
        ...allocation({
          opening: false,
          proformaReference: REF,
          obligationId: await prepaymentId(),
        }),
        expectedVersion: 2,
      });

      expect(response.status).toBe(204);
    });

    it('is undone with a reason, leaving every list', async () => {
      const [first, second] = await recorded();

      await saved(UNDO, undoing(first.obligationId), Role.SystemAdmin);
      const again = await send(
        UNDO,
        undoing(first.obligationId, 4),
        Role.SystemAdmin,
      );
      const unknown = await send(UNDO, undoing('x', 4), Role.SystemAdmin);

      expect(await openingRows()).toEqual([second]);
      const { history } = await account();
      const undone = { opening: true, openingDueDate: '2027-01-05' };
      expect(
        history.filter(
          (entry) =>
            (entry.obligation as { obligationId: string } | null)
              ?.obligationId === first.obligationId,
        ),
      ).toMatchObject([
        { action: 'undo-opening-obligation', obligation: undone },
        { action: 'record-opening-obligation', obligation: undone },
      ]);
      const shown = await account();
      expect(shown.firmOutstanding).toBe(36_000_000);
      expect(again.body).toEqual(
        problem('opening-obligation-already-undone', 400),
      );
      expect(unknown.body).toEqual(
        problem(
          'opening-obligation-not-found',
          404,
          'این تعهد اولیه یافت نشد.',
        ),
      );
    });
  });
});
