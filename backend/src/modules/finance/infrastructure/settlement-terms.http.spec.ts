import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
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

// The settlement terms and delivery schedule routes over HTTP (area 2's
// pinned contract), with the records in memory: no database here.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');

const ELECTRIC_PARS = {
  series: 20,
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165_920_000,
  paymentMethod: '30 درصد پیش پرداخت',
  description: 'تحویل در دو مرحله',
};
const REF = 'in-memory-1';
/** Any obligation id: the domain gives it. */
const ANY_ID: unknown = expect.any(String);

const PREPAYMENT_30 = {
  prepayment: true,
  amountKind: 'percentage',
  amount: 30,
  methods: ['cash'],
  dueBasis: 'after-approval',
  dueDate: null,
  dueDays: 3,
  deliveryNumber: null,
};
const REST_AFTER_INVOICE_1 = {
  prepayment: false,
  amountKind: 'remainder',
  amount: null,
  methods: ['cheque'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 30,
  deliveryNumber: 1,
};

/** A write the scenario needs to have succeeded. */
async function saved(pending: Promise<request.Response>): Promise<void> {
  const response = await pending;
  expect(response.status).toBe(204);
}

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

describe('settlement terms and deliveries over HTTP', () => {
  let sut: SignedInTestApp;

  beforeEach(async () => {
    const finance: DynamicModule = FinanceModule.register(TEST_STACK);
    const statuses = new InMemoryProformaStatusRepository();
    const accounts = new InMemoryCustomerAccountRepository();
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
    await request(sut.app.getHttpServer())
      .post('/api/testing/finance/proformas')
      .send({ proformas: [ELECTRIC_PARS] })
      .expect(204);
  });

  afterEach(async () => {
    await sut.app.close();
  });

  async function send(
    method: 'put' | 'post',
    path: string,
    body: object,
    role: Role = Role.SalesAccountant,
  ) {
    return request(sut.app.getHttpServer())
      [method](`/api/finance/proformas/${path}`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  async function detail(reference = REF) {
    const response = await request(sut.app.getHttpServer())
      .get(`/api/finance/proformas/${reference}`)
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    return response.body as Record<string, unknown> & { version: number };
  }

  function saveDeliveries(body: object, role?: Role) {
    return send('put', `${REF}/deliveries`, body, role);
  }

  function saveTerms(body: object, role?: Role) {
    return send('put', `${REF}/settlement-terms`, body, role);
  }

  it('shows Nosa’s payment terms on the detail', async () => {
    expect(await detail()).toMatchObject({
      nosaPaymentMethod: '30 درصد پیش پرداخت',
      nosaDescription: 'تحویل در دو مرحله',
    });
  });

  it('saves a schedule and terms, then shows them resolved, with the version and the history', async () => {
    await saved(
      saveDeliveries({
        expectedVersion: 0,
        deliveries: [
          { number: 2, date: null, note: '  ' },
          { number: 1, date: '2026-12-26', note: ' مرحله اول ' },
        ],
      }),
    );
    await saved(
      saveTerms({
        expectedVersion: 1,
        terms: [PREPAYMENT_30, REST_AFTER_INVOICE_1],
      }),
    );

    const body = await detail();

    expect(body.version).toBe(2);
    expect(body.deliveries).toEqual([
      { number: 1, date: '2026-12-26', note: 'مرحله اول' },
      { number: 2, date: null, note: null },
    ]);
    expect(body.settlementTerms).toEqual({
      terms: [
        {
          ...PREPAYMENT_30,
          title: 'پیش‌پرداخت',
          resolvedAmount: 49_776_000,
          dueOn: null,
        },
        {
          ...REST_AFTER_INVOICE_1,
          title: 'قسط 1',
          resolvedAmount: 116_144_000,
          dueOn: '2027-01-25',
        },
      ],
      total: 165_920_000,
      finalAmount: 165_920_000,
      complete: true,
    });
    expect(body.obligations).toEqual([]);
    expect(
      (body.history as { move: string; reason: string | null }[]).map(
        (entry) => [entry.move, entry.reason],
      ),
    ).toEqual([
      ['register-terms', null],
      ['register-deliveries', null],
    ]);
  });

  it('derives obligations on approval and shows them, the prepayment firm', async () => {
    await saved(
      saveTerms({
        expectedVersion: 0,
        terms: [
          PREPAYMENT_30,
          {
            ...REST_AFTER_INVOICE_1,
            dueBasis: 'after-approval',
            deliveryNumber: null,
          },
        ],
      }),
    );
    await saved(
      send('post', `${REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-03',
      }),
    );

    const body = await detail();

    expect(body.obligations).toEqual([
      {
        id: ANY_ID,
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 49_776_000,
        dueDate: '2026-12-06',
        methods: ['cash'],
        state: 'active',
        outReason: null,
        outAt: null,
        invoice: null,
        outInvoice: null,
        settled: 0,
        released: 0,
        stillOwed: 49_776_000,
        settlements: [],
      },
      {
        id: ANY_ID,
        termTitle: 'قسط 1',
        kind: 'forecast',
        amount: 116_144_000,
        dueDate: '2027-01-02',
        methods: ['cheque'],
        state: 'active',
        outReason: null,
        outAt: null,
        invoice: null,
        outInvoice: null,
        settled: null,
        released: null,
        stillOwed: null,
        settlements: [],
      },
    ]);
  });

  it('flags an approved pro-forma without terms in the list', async () => {
    await saved(
      send('post', `${REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-03',
      }),
    );

    const response = await request(sut.app.getHttpServer())
      .get('/api/finance/proformas')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant));

    expect(
      (response.body as { items: { flags: string[] }[] }).items[0].flags,
    ).toEqual(['incomplete-terms']);
  });

  describe('refusals, in the contract’s order', () => {
    it('answers 404 proforma-not-found for a reference the sales data does not have', async () => {
      const response = await send('put', 'in-memory-9/settlement-terms', {
        expectedVersion: 0,
        terms: [PREPAYMENT_30],
      });

      expect(response.status).toBe(404);
      expect(response.body).toEqual(problem('proforma-not-found', 404));
    });

    it('answers 409 proforma-changed for a stale version', async () => {
      const response = await saveDeliveries({
        expectedVersion: 3,
        deliveries: [],
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        problem(
          'proforma-changed',
          409,
          'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
        ),
      );
    });

    it('answers 409 settlement-not-editable for a void pro-forma', async () => {
      await saved(
        send('post', `${REF}/voiding`, {
          expectedStatus: 'awaiting',
          reason: 'انصراف',
        }),
      );

      const response = await saveTerms({
        expectedVersion: 1,
        terms: [PREPAYMENT_30],
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        problem(
          'settlement-not-editable',
          409,
          'شرایط تسویه و برنامه تحویل پیش‌فاکتور باطل یا مختومه تغییر نمی کند؛ ابتدا آن را بازگشایی کنید.',
        ),
      );
    });

    it('answers 400 proforma-move-reason-required for a change of an approved pro-forma without a reason', async () => {
      await saved(
        send('post', `${REF}/approval`, {
          expectedStatus: 'awaiting',
          approvalDate: '2026-12-03',
        }),
      );

      const response = await saveDeliveries({
        expectedVersion: 1,
        reason: ' '.repeat(3),
        deliveries: [],
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem('proforma-move-reason-required', 400, 'دلیل را بنویسید.'),
      );
    });

    it.each([
      ['no terms', { terms: [] }],
      [
        'a fixed amount of 0',
        { terms: [{ ...PREPAYMENT_30, amountKind: 'fixed', amount: 0 }] },
      ],
      ['a percentage of 101', { terms: [{ ...PREPAYMENT_30, amount: 101 }] }],
      ['a percentage of 2.5', { terms: [{ ...PREPAYMENT_30, amount: 2.5 }] }],
      ['no payment method', { terms: [{ ...PREPAYMENT_30, methods: [] }] }],
      [
        'an unknown payment method',
        { terms: [{ ...PREPAYMENT_30, methods: ['gold'] }] },
      ],
      [
        'a method twice',
        { terms: [{ ...PREPAYMENT_30, methods: ['cash', 'cash'] }] },
      ],
      [
        'a date basis without a date',
        { terms: [{ ...PREPAYMENT_30, dueBasis: 'date' }] },
      ],
      [
        'a date that does not exist',
        {
          terms: [
            { ...PREPAYMENT_30, dueBasis: 'date', dueDate: '2026-02-30' },
          ],
        },
      ],
      ['negative days', { terms: [{ ...PREPAYMENT_30, dueDays: -1 }] }],
      [
        'a delivery term without a delivery',
        { terms: [{ ...REST_AFTER_INVOICE_1, deliveryNumber: null }] },
      ],
      ['an unknown field', { terms: [{ ...PREPAYMENT_30, colour: 'red' }] }],
    ])(
      'answers 400 validation-error for terms with %s',
      async (_case, body) => {
        const response = await saveTerms({ expectedVersion: 0, ...body });

        expect(response.status).toBe(400);
        expect(response.body).toEqual(problem('validation-error', 400));
      },
    );

    it.each([
      [
        'a delivery number repeated',
        [
          { number: 1, date: null, note: null },
          { number: 1, date: null, note: null },
        ],
      ],
      ['a delivery number of 0', [{ number: 0, date: null, note: null }]],
      [
        'a note over 200 characters',
        [{ number: 1, date: null, note: 'ا'.repeat(201) }],
      ],
      ['a date left out', [{ number: 1, note: null }]],
    ])(
      'answers 400 validation-error for a schedule with %s',
      async (_case, deliveries) => {
        const response = await saveDeliveries({
          expectedVersion: 0,
          deliveries,
        });

        expect(response.status).toBe(400);
        expect(response.body).toEqual(problem('validation-error', 400));
      },
    );

    it('answers 400 settlement-delivery-not-found naming the delivery', async () => {
      const response = await saveTerms({
        expectedVersion: 0,
        terms: [PREPAYMENT_30, { ...REST_AFTER_INVOICE_1, deliveryNumber: 3 }],
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'settlement-delivery-not-found',
          400,
          'تحویل 3 در برنامه تحویل این پیش‌فاکتور نیست.',
        ),
      );
    });

    it('answers 400 settlement-terms-multiple-remainders', async () => {
      const response = await saveTerms({
        expectedVersion: 0,
        terms: [
          { ...PREPAYMENT_30, amountKind: 'remainder', amount: null },
          { ...REST_AFTER_INVOICE_1, dueBasis: 'after-approval' },
        ],
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'settlement-terms-multiple-remainders',
          400,
          'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.',
        ),
      );
    });

    it('answers 409 delivery-in-use naming the delivery and the terms using it', async () => {
      await saved(
        saveDeliveries({
          expectedVersion: 0,
          deliveries: [{ number: 1, date: '2026-12-26', note: null }],
        }),
      );
      await saved(
        saveTerms({
          expectedVersion: 1,
          terms: [PREPAYMENT_30, REST_AFTER_INVOICE_1],
        }),
      );

      const response = await saveDeliveries({
        expectedVersion: 2,
        deliveries: [],
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        expect.objectContaining({
          type: 'https://my-api-doc.dev/problems/delivery-in-use',
          status: 409,
          detail: 'تحویل 1 در «قسط 1» استفاده شده است و حذف نمی شود.',
          terms: ['قسط 1'],
        }),
      );
    });

    it('answers 400 delivery-date-before-proforma', async () => {
      const response = await saveDeliveries({
        expectedVersion: 0,
        deliveries: [{ number: 1, date: '2026-11-22', note: null }],
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'delivery-date-before-proforma',
          400,
          'تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
        ),
      );
    });

    it('answers 403 to a role outside finance', async () => {
      const response = await saveDeliveries(
        { expectedVersion: 0, deliveries: [] },
        Role.Management,
      );

      expect(response.status).toBe(403);
    });
  });
});
