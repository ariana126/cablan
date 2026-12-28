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
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  Clock,
  FINANCE_ROLES,
  PostTruncateHook,
  Role,
} from '@framework/domain';
import { FeatureFlags, FeaturesModule } from '@framework/infrastructure';
import {
  ProviderOverride,
  signedInTestApp,
} from '@framework/infrastructure/http/support/signed-in-test-app';
import { DynamicModule, Logger } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ConnectionPool } from 'mssql';
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestDataReset } from './testing/finance-test-data-reset';
import { FinanceTestingModule } from './testing/finance-testing.module';
import { InMemorySalesDocuments } from './testing/in-memory-sales-documents';

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

// The Gherkin's four pro-formas, as the testing endpoint takes them.
const FOUR_PROFORMAS = [
  {
    series: 20,
    number: '1405091401',
    date: '2026-12-05',
    validUntil: null,
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 168_520_000,
  },
  {
    series: 20,
    number: '1405090801',
    date: '2026-11-29',
    validUntil: '2026-12-11',
    customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
    finalAmount: 165_920_000,
  },
  {
    series: 10,
    number: '1405090501',
    date: '2026-11-26',
    validUntil: '2026-12-06',
    customer: { detailCode: '02/1/003', name: 'نور تابان' },
    finalAmount: 50_000_000,
  },
  {
    series: 20,
    number: '1405072001',
    date: '2026-10-12',
    validUntil: '2026-10-22',
    customer: { detailCode: '02/1/003', name: 'نور تابان' },
    finalAmount: 99_000_000,
  },
];

interface ListedBody {
  items: { number: string; customer: unknown }[];
}

// `expect`'s asymmetric matchers are typed `any`; held as `unknown`.
const ANY_REFERENCE: unknown = expect.any(String);
const SALES_DATA_UNAVAILABLE_TYPE: unknown = expect.stringMatching(
  /\/sales-data-unavailable$/,
);

const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);

// Status records in memory: these specs run without a database. "Today" is
// held at 2026-12-01 (Tehran), so no pro-forma here is near its expiry.
function statusesInMemory(): ProviderOverride[] {
  const statuses = new InMemoryProformaStatusRepository();
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  return [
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
    {
      token: Clock,
      useValue: new FixedClock(new Date('2026-12-01T06:30:00.000Z')),
    },
  ];
}

async function financeOn(settings = TEST_STACK) {
  const finance: DynamicModule = FinanceModule.register(settings);
  return signedInTestApp(
    [
      CqrsModule.forRoot(),
      FeaturesModule.register(
        FeatureFlags.fromEnvironment({ FINANCE_ENABLED: 'true' }),
      ),
      finance,
      FinanceTestingModule.register(finance),
    ],
    statusesInMemory(),
  );
}

async function financeOff() {
  return signedInTestApp([
    CqrsModule.forRoot(),
    FeaturesModule.register(
      FeatureFlags.fromEnvironment({ FINANCE_ENABLED: 'false' }),
    ),
  ]);
}

describe('finance over HTTP', () => {
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    jest.restoreAllMocks();
    await close?.();
    close = undefined;
  });

  describe('GET /api/finance/proformas', () => {
    it.each(FINANCE_ROLES)(
      'lists the series-20 pro-formas from the start on, newest first, to the %s',
      async (role) => {
        const sut = await financeOn();
        close = () => sut.app.close();
        const server = sut.app.getHttpServer();
        await request(server)
          .post('/api/testing/finance/proformas')
          .send({ proformas: FOUR_PROFORMAS })
          .expect(204);

        const response = await request(server)
          .get('/api/finance/proformas')
          .set('Authorization', await sut.bearerFor(role));

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
          items: [
            {
              reference: ANY_REFERENCE,
              number: '1405091401',
              date: '2026-12-05',
              validUntil: null,
              customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
              finalAmount: 168_520_000,
              status: 'awaiting',
              approvalDate: null,
              flags: ['no-validity-date'],
              invoiceCount: 0,
            },
            {
              reference: ANY_REFERENCE,
              number: '1405090801',
              date: '2026-11-29',
              validUntil: '2026-12-11',
              customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
              finalAmount: 165_920_000,
              status: 'awaiting',
              approvalDate: null,
              flags: [],
              invoiceCount: 0,
            },
          ],
        });
      },
    );

    it('shows a pro-forma of an unknown customer with a customer of nulls', async () => {
      const sut = await financeOn();
      close = () => sut.app.close();
      const server = sut.app.getHttpServer();
      await request(server)
        .post('/api/testing/finance/proformas')
        .send({ proformas: [{ ...FOUR_PROFORMAS[0], customer: null }] })
        .expect(204);

      const response = await request(server)
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(Role.SalesAccountant));

      expect((response.body as ListedBody).items[0].customer).toEqual({
        detailCode: null,
        name: null,
      });
    });

    it.each(NON_FINANCE_ROLES)('is forbidden to the %s', async (role) => {
      const sut = await financeOn();
      close = () => sut.app.close();

      const response = await request(sut.app.getHttpServer())
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(role));

      expect(response.status).toBe(403);
    });

    it('answers 503 sales-data-unavailable when the sales data cannot be read', async () => {
      const sut = await financeOn();
      close = () => sut.app.close();
      jest
        .spyOn(sut.app.get(InMemorySalesDocuments), 'proformasSince')
        .mockRejectedValue(SalesDataUnavailable.because('connection refused'));

      const response = await request(sut.app.getHttpServer())
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(Role.SalesManager));

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({
        type: SALES_DATA_UNAVAILABLE_TYPE,
        status: 503,
      });
    });
  });

  it('answers 500 rather than round a final amount JSON cannot carry exactly', async () => {
    const sut = await financeOn();
    close = () => sut.app.close();
    jest
      .spyOn(sut.app.get(InMemorySalesDocuments), 'proformasSince')
      .mockResolvedValue([
        {
          reference: 'in-memory-1',
          number: '1405091401',
          date: CalendarDate.fromString('2026-12-05'),
          validUntil: null,
          customer: null,
          finalAmount: 9_007_199_254_740_993n,
        },
      ]);
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    const response = await request(sut.app.getHttpServer())
      .get('/api/finance/proformas')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant));

    expect(response.status).toBe(500);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('9007199254740993'),
    );
  });

  describe('with finance off', () => {
    it.each(Object.values(Role))('answers 404 to the %s', async (role) => {
      const sut = await financeOff();
      close = () => sut.app.close();

      const response = await request(sut.app.getHttpServer())
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(role));

      expect(response.status).toBe(404);
    });

    it('opens no connection to Nosa', async () => {
      const connect = jest.spyOn(ConnectionPool.prototype, 'connect');
      const sut = await financeOff();
      close = () => sut.app.close();

      await request(sut.app.getHttpServer())
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(Role.SystemAdmin));

      expect(connect).not.toHaveBeenCalled();
    });
  });

  it('opens no connection to Nosa at startup, even with Nosa as the source', async () => {
    const connect = jest.spyOn(ConnectionPool.prototype, 'connect');

    const sut = await signedInTestApp(
      [
        CqrsModule.forRoot(),
        FinanceModule.register(
          FinanceSettings.fromEnvironment({
            NODE_ENV: 'production',
            FINANCE_START_DATE: '2026-10-01',
            SALES_DATA_SOURCE: 'nosa',
            NOSA_HOST: '192.0.2.10',
            NOSA_PORT: '1433',
            NOSA_USER: 'reader',
            NOSA_PASSWORD: 'secret',
            NOSA_DATABASE: '_AccXP_14055',
            NOSA_TLS_INSECURE: 'true',
          }),
        ),
      ],
      statusesInMemory(),
    );
    close = () => sut.app.close();

    expect(connect).not.toHaveBeenCalled();
  });

  describe('the testing endpoints', () => {
    it('move the start date', async () => {
      const sut = await financeOn();
      close = () => sut.app.close();
      const server = sut.app.getHttpServer();
      await request(server)
        .post('/api/testing/finance/proformas')
        .send({ proformas: FOUR_PROFORMAS })
        .expect(204);

      await request(server)
        .put('/api/testing/finance/start-date')
        .send({ date: '2026-12-01' })
        .expect(204);
      const response = await request(server)
        .get('/api/finance/proformas')
        .set('Authorization', await sut.bearerFor(Role.SalesAccountant));

      expect(
        (response.body as ListedBody).items.map((item) => item.number),
      ).toEqual(['1405091401']);
    });

    it('refuse a start date that does not exist', async () => {
      const sut = await financeOn();
      close = () => sut.app.close();

      const response = await request(sut.app.getHttpServer())
        .put('/api/testing/finance/start-date')
        .send({ date: '2026-02-30' });

      expect(response.status).toBe(400);
    });

    it('are reset after a truncate: no pro-formas, the configured start date', async () => {
      const sut = await financeOn();
      close = () => sut.app.close();
      const server = sut.app.getHttpServer();
      await request(server)
        .post('/api/testing/finance/proformas')
        .send({ proformas: FOUR_PROFORMAS })
        .expect(204);
      await request(server)
        .put('/api/testing/finance/start-date')
        .send({ date: '2026-01-01' })
        .expect(204);
      const reset = sut.app.get(FinanceTestDataReset);

      await reset.run();

      expect(reset).toBeInstanceOf(PostTruncateHook);
      const bearer = await sut.bearerFor(Role.SalesAccountant);
      const afterReset = await request(server)
        .get('/api/finance/proformas')
        .set('Authorization', bearer);
      expect(afterReset.body).toEqual({ items: [] });
      await request(server)
        .post('/api/testing/finance/proformas')
        .send({ proformas: [FOUR_PROFORMAS[3]] }) // 2026-10-12, before 2026-10-23
        .expect(204);
      const beforeTheConfiguredStart = await request(server)
        .get('/api/finance/proformas')
        .set('Authorization', bearer);
      expect(beforeTheConfiguredStart.body).toEqual({ items: [] });
    });
  });
});
