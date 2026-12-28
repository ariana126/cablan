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

// Area 8's two lists over HTTP, the sales data and finance's records in
// memory. Today is 1405/09/16 in Tehran: a sign-in's token carries the real
// time, so a fixed clock ahead of it would find it expired.

const TEST_STACK = FinanceSettings.fromEnvironment({
  NODE_ENV: 'test',
  FINANCE_START_DATE: '2026-10-23',
});
const NOW = new Date('2026-12-07T06:30:00.000Z');
const CUSTOMER = { detailCode: '02/1/002', name: 'الکتریک پارس' };

const NON_FINANCE_ROLES = Object.values(Role).filter(
  (role) => !FINANCE_ROLES.includes(role),
);

describe('the follow-ups and the received cheques over HTTP (area 8)', () => {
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

  async function read(path: string, role = Role.SalesManager) {
    return request(sut.app.getHttpServer())
      .get(`/api/finance/${path}`)
      .set('Authorization', await sut.bearerFor(role));
  }

  async function seedProforma(facts: object = {}) {
    await seed('proformas', {
      proformas: [
        {
          series: 20,
          number: '1405091401',
          date: '2026-12-05',
          validUntil: '2026-12-06',
          customer: CUSTOMER,
          finalAmount: 50_000_000,
          ...facts,
        },
      ],
    });
  }

  /** The treasurer's decisions: each receipt to sales. */
  function toSales(...references: string[]) {
    accounts.holds(
      allocatedToSales(
        CustomerAccount.opened(CUSTOMER.detailCode),
        ...references,
      ),
    );
  }

  /** Both to sales: cheque 594227, and a line unlike its voucher's cheque. */
  async function seedReceipts() {
    const line = {
      voucherNumber: '530',
      date: '2026-12-05',
      customer: CUSTOMER,
      description: 'دریافت چک',
      amount: 8_000_000,
    };
    const cheque = {
      voucherNumber: '530',
      number: '594227',
      bank: null,
      dueDate: '2027-01-19',
      detailCode: CUSTOMER.detailCode,
      amount: 8_000_000,
      moves: [{ to: 'passed-on', date: '2026-12-06' }],
    };
    await seed('receipts', {
      receipts: [line, { ...line, voucherNumber: '531', amount: 4_000_000 }],
      cheques: [cheque, { ...cheque, voucherNumber: '531', number: '594228' }],
    });
    toSales('chq-530-594227', 'rcp-531-1');
  }

  it.each(FINANCE_ROLES)('answers the follow-ups to the %s', async (role) => {
    await seedProforma();
    await seedReceipts();
    await seed('invoices', {
      invoices: [
        {
          number: '10801',
          date: '2026-12-04',
          totalAmount: 1_000_000,
          customer: null,
          lines: [],
        },
      ],
    });

    const response = await read('follow-ups', role);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        {
          kind: 'cheque-mismatch',
          date: null,
          amount: 4_000_000,
          customer: CUSTOMER,
          title: 'دریافت چک',
          proformaReference: null,
          invoiceReference: null,
        },
        {
          kind: 'invoice-without-terms',
          date: '2026-12-04',
          amount: 1_000_000,
          customer: null,
          title: 'فاکتور 10801',
          proformaReference: null,
          invoiceReference: 'inv-10801',
        },
        {
          kind: 'unallocated-receipt',
          date: null,
          amount: 8_000_000,
          customer: CUSTOMER,
          title: '1 دریافت',
          proformaReference: null,
          invoiceReference: null,
        },
        {
          kind: 'expired-proforma',
          date: '2026-12-06',
          amount: 50_000_000,
          customer: CUSTOMER,
          title: 'پیش‌فاکتور 1405091401',
          proformaReference: 'in-memory-1',
          invoiceReference: null,
        },
      ],
    });
  });

  it('answers the terms an approved pro-forma lacks, for its whole amount', async () => {
    await seedProforma({ validUntil: null, finalAmount: 15_000_000 });
    await request(sut.app.getHttpServer())
      .post('/api/finance/proformas/in-memory-1/approval')
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send({ expectedStatus: 'awaiting', approvalDate: '2026-12-07' })
      .expect(204);

    const response = await read('follow-ups');

    expect(response.body).toEqual({
      items: [
        {
          kind: 'incomplete-terms',
          date: null,
          amount: 15_000_000,
          customer: CUSTOMER,
          title: 'پیش‌فاکتور 1405091401',
          proformaReference: 'in-memory-1',
          invoiceReference: null,
        },
      ],
    });
  });

  it.each(FINANCE_ROLES)('answers the cheques to the %s', async (role) => {
    await seedReceipts();

    const response = await read('cheques', role);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      receivedFrom: '2026-10-23',
      today: '2026-12-07',
      mismatchedLines: { count: 1, amount: 4_000_000 },
      items: [
        {
          reference: 'chq-530-594227',
          number: '594227',
          customer: CUSTOMER,
          receivedOn: '2026-12-05',
          dueDate: '2027-01-19',
          amount: 8_000_000,
          unallocated: 8_000_000,
          state: 'passed-on',
          bouncedOn: null,
          flag: null,
        },
      ],
    });
  });

  describe.each(['follow-ups', 'cheques'])('GET %s', (path) => {
    it.each(NON_FINANCE_ROLES)('is forbidden to the %s', async (role) => {
      const response = await read(path, role);

      expect(response.status).toBe(403);
    });

    it('asks for a sign-in', async () => {
      const response = await request(sut.app.getHttpServer()).get(
        `/api/finance/${path}`,
      );

      expect(response.status).toBe(401);
    });

    it('answers 503 when the sales data cannot be read', async () => {
      jest
        .spyOn(sut.app.get(InMemorySalesDocuments), 'receiptsSince')
        .mockRejectedValue(SalesDataUnavailable.because('connection refused'));

      const response = await read(path);

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({
        type: 'https://my-api-doc.dev/problems/sales-data-unavailable',
        status: 503,
      });
    });

    it('fails rather than round an amount a JSON number cannot carry', async () => {
      const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const line = {
        date: '2026-12-05',
        customer: CUSTOMER,
        description: 'دریافت چک',
        amount: Number.MAX_SAFE_INTEGER,
      };
      const cheque = {
        bank: null,
        dueDate: '2027-01-19',
        detailCode: CUSTOMER.detailCode,
        amount: 1,
      };
      // Two lines unlike their cheques: together beyond what is exact.
      await seed('receipts', {
        receipts: [
          { ...line, voucherNumber: '1' },
          { ...line, voucherNumber: '2' },
          { ...line, voucherNumber: '3' },
          { ...line, voucherNumber: '4' },
        ],
        cheques: [
          { ...cheque, voucherNumber: '1', number: '1' },
          { ...cheque, voucherNumber: '2', number: '2' },
        ],
      });
      toSales('rcp-1-1', 'rcp-2-1', 'rcp-3-1', 'rcp-4-1');

      const response = await read(path);

      expect(response.status).toBe(500);
      expect(logged).toHaveBeenCalledWith(
        expect.stringContaining('beyond what a JSON number carries exactly'),
      );
    });
  });
});
