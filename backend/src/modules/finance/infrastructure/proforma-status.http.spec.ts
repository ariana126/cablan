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
import { Clock, FINANCE_ROLES, Role } from '@framework/domain';
import {
  SignedInTestApp,
  signedInTestApp,
  testUsernameOf,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { DynamicModule } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestingModule } from './testing/finance-testing.module';

// The pro-forma status routes over HTTP (the plan's pinned contract), with
// the status records in memory: no database here.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

// 10:00 on 2026-12-20 in Tehran.
const NOW = new Date('2026-12-20T06:30:00.000Z');

const ARIAN_SIM = {
  series: 20,
  number: '1405091401',
  date: '2026-12-05',
  validUntil: '2026-12-31',
  customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
  finalAmount: 168_520_000,
};
const ELECTRIC_PARS_EXPIRED = {
  series: 20,
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165_920_000,
};
const BEFORE_START = {
  ...ARIAN_SIM,
  number: '1405072001',
  date: '2026-10-12',
  validUntil: null,
};

// The in-memory sales data numbers its references in seeding order.
const ARIAN_SIM_REF = 'in-memory-1';
const EXPIRED_REF = 'in-memory-2';
const BEFORE_START_REF = 'in-memory-3';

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

describe('pro-forma status over HTTP', () => {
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
      .send({ proformas: [ARIAN_SIM, ELECTRIC_PARS_EXPIRED, BEFORE_START] })
      .expect(204);
  });

  afterEach(async () => {
    await sut.app.close();
  });

  async function post(
    path: string,
    body: object,
    role: Role = Role.SalesAccountant,
  ) {
    return request(sut.app.getHttpServer())
      .post(`/api/finance/proformas/${path}`)
      .set('Authorization', await sut.bearerFor(role))
      .send(body);
  }

  async function get(path: string, role: Role = Role.SalesAccountant) {
    return request(sut.app.getHttpServer())
      .get(`/api/finance/proformas${path}`)
      .set('Authorization', await sut.bearerFor(role));
  }

  describe('GET /api/finance/proformas/:reference', () => {
    it('shows an untouched pro-forma: awaiting, its flags, approve or void allowed, no history', async () => {
      const response = await get(`/${ARIAN_SIM_REF}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        reference: ARIAN_SIM_REF,
        number: '1405091401',
        date: '2026-12-05',
        validUntil: '2026-12-31',
        customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
        finalAmount: 168_520_000,
        status: 'awaiting',
        approvalDate: null,
        flags: [],
        invoiceCount: 0,
        allowedMoves: ['approve', 'void'],
        history: [],
        version: 0,
        nosaPaymentMethod: null,
        nosaDescription: null,
        settlementTerms: null,
        deliveries: [],
        obligations: [],
        invoices: [],
        endings: {
          void: { blockedBy: null, released: 0, toCredit: 0, rows: [] },
          close: null,
        },
        link: null,
        linkedFrom: [],
        canLink: true,
        termsProposal: null,
      });
    });

    it('flags an expired open pro-forma', async () => {
      const response = await get(`/${EXPIRED_REF}`);

      expect((response.body as { flags: string[] }).flags).toEqual(['expired']);
    });

    it.each([BEFORE_START_REF, 'in-memory-99'])(
      'answers 404 proforma-not-found for %s, not in the sales data',
      async (reference) => {
        const response = await get(`/${reference}`);

        expect(response.status).toBe(404);
        expect(response.body).toEqual(problem('proforma-not-found', 404));
      },
    );

    it.each(NON_FINANCE_ROLES)('is forbidden to the %s', async (role) => {
      const response = await get(`/${ARIAN_SIM_REF}`, role);

      expect(response.status).toBe(403);
    });
  });

  describe('the moves', () => {
    it.each(FINANCE_ROLES)(
      'approve with no date approves on today, by the %s, listed and in the history',
      async (role) => {
        const approved = await post(
          `${ARIAN_SIM_REF}/approval`,
          { expectedStatus: 'awaiting' },
          role,
        );

        expect(approved.status).toBe(204);
        const detail = await get(`/${ARIAN_SIM_REF}`);
        expect(detail.body).toMatchObject({
          status: 'approved',
          approvalDate: '2026-12-20',
          allowedMoves: ['step-back', 'void', 'close'],
          history: [
            {
              move: 'approve',
              fromStatus: 'awaiting',
              toStatus: 'approved',
              by: testUsernameOf(role),
              at: NOW.toISOString(),
              reason: null,
              approvalDate: '2026-12-20',
            },
          ],
        });
        const list = await get('');
        expect(
          (list.body as { items: { reference: string }[] }).items[0],
        ).toMatchObject({
          reference: ARIAN_SIM_REF,
          status: 'approved',
          approvalDate: '2026-12-20',
        });
      },
    );

    it('step back, approve, close, reopen and void, each 204, the history newest first', async () => {
      await post(`${ARIAN_SIM_REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-18',
      }).then((response) => expect(response.status).toBe(204));
      for (const [path, expectedStatus] of [
        ['step-back', 'approved'],
        ['approval', 'awaiting'],
        ['closure', 'approved'],
        ['reopening', 'closed'],
        ['voiding', 'approved'],
      ]) {
        const response = await post(`${ARIAN_SIM_REF}/${path}`, {
          expectedStatus,
          ...(path === 'approval' ? {} : { reason: `  دلیل ${path}  ` }),
        });
        expect(response.status).toBe(204);
      }

      const detail = await get(`/${ARIAN_SIM_REF}`);

      const body = detail.body as {
        status: string;
        approvalDate: string | null;
        history: { move: string; reason: string | null }[];
      };
      expect(body.status).toBe('void');
      expect(body.approvalDate).toBe('2026-12-20');
      expect(body.history.map((move) => [move.move, move.reason])).toEqual([
        ['void', 'دلیل voiding'],
        ['reopen', 'دلیل reopening'],
        ['close', 'دلیل closure'],
        ['approve', null],
        ['step-back', 'دلیل step-back'],
        ['approve', null],
      ]);
    });

    it.each(NON_FINANCE_ROLES)('are forbidden to the %s', async (role) => {
      const response = await post(
        `${ARIAN_SIM_REF}/approval`,
        { expectedStatus: 'awaiting' },
        role,
      );

      expect(response.status).toBe(403);
    });
  });

  describe('refusals, in the contract’s order', () => {
    it('404 proforma-not-found first, whatever else is wrong', async () => {
      const response = await post(`${BEFORE_START_REF}/closure`, {
        expectedStatus: 'void',
      });

      expect(response.status).toBe(404);
      expect(response.body).toEqual(problem('proforma-not-found', 404));
    });

    it('409 proforma-status-changed when the status seen is not the current one', async () => {
      await post(`${ARIAN_SIM_REF}/approval`, { expectedStatus: 'awaiting' });

      const response = await post(`${ARIAN_SIM_REF}/voiding`, {
        expectedStatus: 'awaiting',
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        problem(
          'proforma-status-changed',
          409,
          'وضعیت این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
        ),
      );
    });

    it('409 proforma-move-not-allowed before a missing reason', async () => {
      const response = await post(`${ARIAN_SIM_REF}/closure`, {
        expectedStatus: 'awaiting',
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        problem(
          'proforma-move-not-allowed',
          409,
          'این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.',
        ),
      );
    });

    it.each([{}, { reason: '' }, { reason: ' '.repeat(3) }])(
      '400 proforma-move-reason-required for %p',
      async (reason) => {
        const response = await post(`${ARIAN_SIM_REF}/voiding`, {
          expectedStatus: 'awaiting',
          ...reason,
        });

        expect(response.status).toBe(400);
        expect(response.body).toEqual(
          problem('proforma-move-reason-required', 400, 'دلیل را بنویسید.'),
        );
      },
    );

    it('400 approval-date-in-future', async () => {
      const response = await post(`${ARIAN_SIM_REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-21',
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'approval-date-in-future',
          400,
          'تاریخ تأیید نمی تواند بعد از امروز باشد.',
        ),
      );
    });

    it('400 approval-date-before-proforma', async () => {
      const response = await post(`${ARIAN_SIM_REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-04',
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual(
        problem(
          'approval-date-before-proforma',
          400,
          'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
        ),
      );
    });

    it('409 proforma-expired for an approval dated after the validity date', async () => {
      const response = await post(`${EXPIRED_REF}/approval`, {
        expectedStatus: 'awaiting',
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual(
        problem(
          'proforma-expired',
          409,
          'اعتبار این پیش‌فاکتور به پایان رسیده است؛ پیش‌فاکتور جدیدی با تاریخ اعتبار جدید در نوسا صادر کنید.',
        ),
      );
    });

    it('approves an expired pro-forma on a day it was still valid', async () => {
      const response = await post(`${EXPIRED_REF}/approval`, {
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-11',
      });

      expect(response.status).toBe(204);
    });

    it.each([
      ['approval', {}],
      ['approval', { expectedStatus: 'pending' }],
      ['approval', { expectedStatus: 'awaiting', approvalDate: '2026-02-30' }],
      ['approval', { expectedStatus: 'awaiting', approvalDate: '1405/09/29' }],
      ['voiding', { expectedStatus: 'awaiting', reason: 'ا'.repeat(501) }],
      ['voiding', { expectedStatus: 'awaiting', reason: 12 }],
      ['voiding', { expectedStatus: 'awaiting', reason: 'دلیل', extra: 1 }],
    ])(
      '400 validation-error for a malformed %s body %p',
      async (path, body) => {
        const response = await post(`${ARIAN_SIM_REF}/${path}`, body);

        expect(response.status).toBe(400);
        expect(response.body).toEqual(problem('validation-error', 400));
      },
    );

    it('accepts a 500-character reason once trimmed', async () => {
      const response = await post(`${ARIAN_SIM_REF}/voiding`, {
        expectedStatus: 'awaiting',
        reason: `  ${'ا'.repeat(500)}  `,
      });

      expect(response.status).toBe(204);
    });
  });
});
