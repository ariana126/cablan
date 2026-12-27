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
import request from 'supertest';

import { FinanceModule } from './finance.module';
import { FinanceSettings } from './finance-settings';
import { FinanceTestDataReset } from './testing/finance-test-data-reset';
import { FinanceTestingModule } from './testing/finance-testing.module';

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});

const PROFORMA = {
  validUntil: null,
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165_920_000,
};

// Referenced as `in-memory-<place>`: 1 is the one with lines, 2 has none,
// 3 is of another series and 4 is dated before the start.
const PROFORMAS = [
  { ...PROFORMA, series: 20, number: '1405090801', date: '2026-11-29' },
  { ...PROFORMA, series: 20, number: '1405091401', date: '2026-12-05' },
  { ...PROFORMA, series: 10, number: '1405090501', date: '2026-11-26' },
  { ...PROFORMA, series: 20, number: '1405072001', date: '2026-10-12' },
];

const CABLE = {
  proformaNumber: '1405090801',
  goodsCode: '101',
  goodsName: 'کابل',
  quantity: '1000',
  unit: 'متر',
  unitPrice: 90_000,
  discount: 0,
  tax: 0,
  fare: 0,
};

const WIRE = {
  ...CABLE,
  goodsCode: '102',
  goodsName: 'سیم',
  unitPrice: 75_000,
  discount: 1_000_000,
  tax: 1_500_000,
  fare: 420_000,
};

const ADJUSTMENT = {
  ...CABLE,
  kind: 'adjustment',
  title: 'کسر گرد کردن',
  goodsCode: '',
  goodsName: '',
  quantity: '',
  unit: '',
  unitPrice: 0,
  discount: 20_000,
};

// `expect`'s asymmetric matchers are typed `any`; held as `unknown`.
const PROFORMA_NOT_FOUND_TYPE: unknown = expect.stringMatching(
  /\/proforma-not-found$/,
);
const SALES_DATA_UNAVAILABLE_TYPE: unknown = expect.stringMatching(
  /\/sales-data-unavailable$/,
);

function setAvailability(
  server: Parameters<typeof request>[0],
  available: boolean,
) {
  return request(server)
    .put('/api/testing/finance/proforma-lines-availability')
    .send({ available })
    .expect(204);
}

const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);

function recordsInMemory(): ProviderOverride[] {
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

describe('a pro-forma’s lines over HTTP', () => {
  let close: (() => Promise<void>) | undefined;

  afterEach(async () => {
    jest.restoreAllMocks();
    await close?.();
    close = undefined;
  });

  async function seeded(lines: object[]) {
    const finance: DynamicModule = FinanceModule.register(TEST_STACK);
    const sut = await signedInTestApp(
      [
        CqrsModule.forRoot(),
        FeaturesModule.register(
          FeatureFlags.fromEnvironment({ FINANCE_ENABLED: 'true' }),
        ),
        finance,
        FinanceTestingModule.register(finance),
      ],
      recordsInMemory(),
    );
    close = () => sut.app.close();
    const server = sut.app.getHttpServer();
    await request(server)
      .post('/api/testing/finance/proformas')
      .send({ proformas: PROFORMAS })
      .expect(204);
    await request(server)
      .post('/api/testing/finance/proforma-lines')
      .send({ lines })
      .expect(204);
    const bearer = await sut.bearerFor(Role.SystemAdmin);
    const read = (reference: string, authorization = bearer) =>
      request(server)
        .get(`/api/finance/proformas/${reference}/lines`)
        .set('Authorization', authorization);
    return { sut, server, read };
  }

  it.each(FINANCE_ROLES)(
    'answers the lines in order, with their total, to the %s',
    async (role) => {
      const { sut, read } = await seeded([CABLE, WIRE]);

      const response = await read('in-memory-1', await sut.bearerFor(role));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        items: [
          {
            kind: 'goods',
            goodsCode: '101',
            title: 'کابل',
            quantity: '1000',
            unit: 'متر',
            unitPrice: 90_000,
            discount: 0,
            tax: 0,
            fare: 0,
            amount: 90_000_000,
          },
          {
            kind: 'goods',
            goodsCode: '102',
            title: 'سیم',
            quantity: '1000',
            unit: 'متر',
            unitPrice: 75_000,
            discount: 1_000_000,
            tax: 1_500_000,
            fare: 420_000,
            amount: 75_920_000,
          },
        ],
        total: 165_920_000,
      });
    },
  );

  it('answers an adjustment with no goods code, quantity or unit price, and counts it', async () => {
    const { read } = await seeded([CABLE, ADJUSTMENT]);

    const response = await read('in-memory-1');

    expect(response.body).toMatchObject({
      items: [
        { kind: 'goods' },
        {
          kind: 'adjustment',
          goodsCode: null,
          title: 'کسر گرد کردن',
          quantity: null,
          unit: null,
          unitPrice: null,
          discount: 20_000,
          tax: 0,
          fare: 0,
          amount: -20_000,
        },
      ],
      total: 89_980_000,
    });
  });

  it('answers no items and a total of 0 for a pro-forma without lines', async () => {
    const { read } = await seeded([CABLE]);

    const response = await read('in-memory-2');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], total: 0 });
  });

  it.each([
    ['not in the sales data', 'in-memory-99'],
    ['of another series', 'in-memory-3'],
    ['dated before the start', 'in-memory-4'],
  ])('does not find a pro-forma %s', async (_, reference) => {
    const { read } = await seeded([CABLE]);

    const response = await read(reference);

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      type: PROFORMA_NOT_FOUND_TYPE,
    });
  });

  it('answers 503 while the lines alone cannot be read, and again once they can', async () => {
    const { sut, server, read } = await seeded([CABLE]);
    await setAvailability(server, false);

    const refused = await read('in-memory-1');

    expect(refused.status).toBe(503);
    expect(refused.body).toMatchObject({
      type: SALES_DATA_UNAVAILABLE_TYPE,
    });
    await request(server)
      .get('/api/finance/proformas/in-memory-1')
      .set('Authorization', await sut.bearerFor(Role.SystemAdmin))
      .expect(200);
    await setAvailability(server, true);
    const answered = await read('in-memory-1');
    expect(answered.status).toBe(200);
  });

  it('holds no line and reads them again after a truncate', async () => {
    const { sut, server, read } = await seeded([CABLE]);
    await setAvailability(server, false);
    const reset = sut.app.get(FinanceTestDataReset);
    expect(reset).toBeInstanceOf(PostTruncateHook);

    await reset.run();

    await request(server)
      .post('/api/testing/finance/proformas')
      .send({ proformas: PROFORMAS })
      .expect(204);
    const response = await read('in-memory-1');
    expect(response.body).toEqual({ items: [], total: 0 });
  });

  it.each(NON_FINANCE_ROLES)('refuses the %s', async (role) => {
    const { sut, read } = await seeded([CABLE]);

    const response = await read('in-memory-1', await sut.bearerFor(role));

    expect(response.status).toBe(403);
  });

  it.each([
    [
      'a line’s amount',
      [{ ...CABLE, quantity: '2', unitPrice: Number.MAX_SAFE_INTEGER }],
    ],
    [
      'the total',
      [
        { ...CABLE, quantity: '1', unitPrice: Number.MAX_SAFE_INTEGER },
        { ...CABLE, quantity: '1', unitPrice: 1 },
      ],
    ],
  ])(
    'answers 500, and logs it, rather than round %s JSON cannot carry exactly',
    async (_, lines) => {
      const { read } = await seeded(lines);
      const logged = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});

      const response = await read('in-memory-1');

      expect(response.status).toBe(500);
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining('in-memory-1'),
      );
    },
  );
});
