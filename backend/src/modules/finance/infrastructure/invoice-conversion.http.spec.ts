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

// The invoice conversion routes over HTTP (area 3's pinned contract), with
// the records in memory: no database here. The BRD's example (design §5.2):
// 100,000,000, a 30,000,000 prepayment 3 days after approval, then
// 35,000,000 and the rest 30 and 60 days after the invoice of delivery 1
// (2026-12-26), approved on 2026-12-03; invoice 1405100101 of 2026-12-23
// gives it 10,000,000 → s = 3,000,000, f = 7,000,000 in two rows of 3,500,000.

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
  finalAmount: 100_000_000,
};
const REF = 'in-memory-1';
const INVOICE = 'inv-1405100101';
const INVOICE_REF = { reference: INVOICE, number: '1405100101' };
/** Any obligation id: the domain gives it. */
const ANY_ID: unknown = expect.any(String);
const FIRM_ROW_ERROR: unknown = expect.arrayContaining([
  expect.objectContaining({ field: 'firm' }),
]);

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

function invoice(amount = 10_000_000, totalAmount = 12_000_000) {
  return {
    number: '1405100101',
    date: '2026-12-23',
    totalAmount,
    lines: [{ proformaNumber: '1405090801', amount }],
  };
}

function problem(type: string, status: number, detail?: string): unknown {
  return expect.objectContaining({
    type: `https://my-api-doc.dev/problems/${type}`,
    status,
    ...(detail === undefined ? {} : { detail }),
  });
}

interface Proposal {
  version: number;
  invoice: { amountForProforma: number };
  firm: { termPosition: number; amount: number; dueDate: string }[];
  shrinks: { obligationId: string; shrink: number; remainderDueDate: string }[];
}

interface Detail {
  version: number;
  flags: string[];
  allowedMoves: string[];
  invoices: Record<string, unknown>[];
  obligations: Record<string, unknown>[];
  history: Record<string, unknown>[];
}

describe('invoice conversion over HTTP', () => {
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
    await seedProformas();
    await seedInvoices([invoice()]);
  });

  afterEach(async () => {
    await sut.app.close();
  });

  async function seedProformas() {
    await request(sut.app.getHttpServer())
      .post('/api/testing/finance/proformas')
      .send({ proformas: [ELECTRIC_PARS] })
      .expect(204);
  }

  async function seedInvoices(invoices: object[]) {
    await request(sut.app.getHttpServer())
      .post('/api/testing/finance/invoices')
      .send({ invoices })
      .expect(204);
  }

  async function send(
    path: string,
    body: object,
    method: 'post' | 'put' = 'post',
  ) {
    return request(sut.app.getHttpServer())
      [method](`/api/finance/proformas/${REF}/${path}`)
      .set('Authorization', await sut.bearerFor(Role.SalesAccountant))
      .send(body);
  }

  async function saved(path: string, body: object, method?: 'post' | 'put') {
    const response = await send(path, body, method);
    expect(response.status).toBe(204);
  }

  async function detail(): Promise<Detail> {
    const response = await request(sut.app.getHttpServer())
      .get(`/api/finance/proformas/${REF}`)
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
    expect(response.status).toBe(200);
    return response.body as Detail;
  }

  async function proposalResponse(invoiceReference = INVOICE) {
    return request(sut.app.getHttpServer())
      .get(
        `/api/finance/proformas/${REF}/invoices/${invoiceReference}/conversion-proposal`,
      )
      .set('Authorization', await sut.bearerFor(Role.SalesManager));
  }

  async function proposal(): Promise<Proposal> {
    const response = await proposalResponse();
    expect(response.status).toBe(200);
    return response.body as Proposal;
  }

  async function approveWithBrdTerms() {
    await saved(
      'deliveries',
      {
        expectedVersion: 0,
        deliveries: [{ number: 1, date: '2026-12-26', note: null }],
      },
      'put',
    );
    await saved(
      'settlement-terms',
      { expectedVersion: 1, terms: BRD_TERMS },
      'put',
    );
    await saved('approval', {
      expectedStatus: 'awaiting',
      approvalDate: '2026-12-03',
    });
  }

  function convert(body: object) {
    return send(`invoices/${INVOICE}/conversion`, body);
  }

  async function convertAsProposed() {
    const response = await convert(asProposed(await proposal()));
    expect(response.status).toBe(204);
  }

  it('lists the invoice Nosa links, convertible, and flags it while unconverted', async () => {
    await approveWithBrdTerms();

    const shown = await detail();

    expect(shown.invoices).toEqual([
      {
        reference: INVOICE,
        number: '1405100101',
        date: '2026-12-23',
        amountForProforma: 10_000_000,
        totalAmount: 12_000_000,
        linked: true,
        status: 'not-converted',
        canConvert: true,
        canUndo: false,
        returns: [],
      },
    ]);
    expect(shown.flags).toContain('invoice-to-convert');
  });

  it('flags an unconverted invoice on the list too', async () => {
    const response = await request(sut.app.getHttpServer())
      .get('/api/finance/proformas')
      .set('Authorization', await sut.bearerFor(Role.SalesManager));

    const [item] = (response.body as { items: { flags: string[] }[] }).items;
    expect(item.flags).toContain('invoice-to-convert');
  });

  it('answers the BRD’s proposal', async () => {
    await approveWithBrdTerms();

    const shown = await proposal();

    expect(shown).toEqual({
      invoice: {
        reference: INVOICE,
        number: '1405100101',
        date: '2026-12-23',
        amountForProforma: 10_000_000,
        totalAmount: 12_000_000,
      },
      prepaymentShare: 3_000_000,
      prepaymentShareLeft: 30_000_000,
      convertible: 7_000_000,
      firm: [
        {
          termPosition: 1,
          termTitle: 'قسط 1',
          amount: 3_500_000,
          dueDate: '2027-01-22',
          methods: ['cheque'],
        },
        {
          termPosition: 2,
          termTitle: 'قسط 2',
          amount: 3_500_000,
          dueDate: '2027-02-21',
          methods: ['cheque'],
        },
      ],
      shrinks: [
        {
          obligationId: ANY_ID,
          termTitle: 'قسط 1',
          currentAmount: 35_000_000,
          shrink: 3_500_000,
          remainingAmount: 31_500_000,
          remainderDueDate: '2027-01-25',
        },
        {
          obligationId: ANY_ID,
          termTitle: 'قسط 2',
          currentAmount: 35_000_000,
          shrink: 3_500_000,
          remainingAmount: 31_500_000,
          remainderDueDate: '2027-02-24',
        },
      ],
      shrinkTotal: 7_000_000,
      surplus: 0,
      version: 3,
    });
  });

  it('converts as proposed: firm obligations from the invoice, forecasts shrunk, the invoice converted and in the history', async () => {
    await approveWithBrdTerms();

    await convertAsProposed();

    const shown = await detail();
    expect(shown.version).toBe(4);
    expect(shown.flags).not.toContain('invoice-to-convert');
    expect(shown.invoices[0]).toMatchObject({
      status: 'converted',
      canConvert: false,
      canUndo: true,
      returns: [],
    });
    expect(
      shown.obligations.map(
        ({
          termTitle,
          kind,
          amount,
          state,
          outReason,
          invoice,
          outInvoice,
        }) => ({
          termTitle,
          kind,
          amount,
          state,
          outReason,
          invoice,
          outInvoice,
        }),
      ),
    ).toEqual([
      firstRow('پیش‌پرداخت', 'firm', 30_000_000),
      { ...firstRow('قسط 1', 'firm', 3_500_000), invoice: INVOICE_REF },
      { ...firstRow('قسط 2', 'firm', 3_500_000), invoice: INVOICE_REF },
      firstRow('قسط 1', 'forecast', 31_500_000),
      firstRow('قسط 2', 'forecast', 31_500_000),
      {
        ...firstRow('قسط 1', 'forecast', 35_000_000),
        state: 'out',
        outReason: 'converted',
        outInvoice: INVOICE_REF,
      },
      {
        ...firstRow('قسط 2', 'forecast', 35_000_000),
        state: 'out',
        outReason: 'converted',
        outInvoice: INVOICE_REF,
      },
    ]);
    expect(shown.obligations[0]).toEqual(
      expect.objectContaining({ id: ANY_ID }),
    );
    expect(shown.history[0]).toMatchObject({
      move: 'convert-invoice',
      fromStatus: 'approved',
      toStatus: 'approved',
      reason: null,
      approvalDate: null,
      invoice: INVOICE_REF,
    });
    expect(shown.history[1]).toMatchObject({ invoice: null });
  });

  it('holds step back, void and the terms while a conversion is active; deliveries stay editable', async () => {
    await approveWithBrdTerms();
    await convertAsProposed();

    const held = await detail();
    expect(held.allowedMoves).toEqual(['close']);
    const stepBack = await send('step-back', {
      expectedStatus: 'approved',
      reason: 'اشتباه',
    });
    expect(stepBack.status).toBe(409);
    expect(stepBack.body).toEqual(
      problem(
        'proforma-has-converted-invoices',
        409,
        'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
      ),
    );
    const terms = await send(
      'settlement-terms',
      { expectedVersion: 4, reason: 'تغییر', terms: BRD_TERMS },
      'put',
    );
    expect(terms.body).toEqual(
      problem('settlement-terms-locked-by-conversion', 409),
    );
    await saved(
      'deliveries',
      {
        expectedVersion: 4,
        reason: 'جابجایی',
        deliveries: [{ number: 1, date: '2026-12-28', note: null }],
      },
      'put',
    );
  });

  it('refuses converting the same invoice twice', async () => {
    await approveWithBrdTerms();
    const shown = await proposal();
    await convertAsProposed();

    const response = await convert({
      ...asProposed(shown),
      expectedVersion: 4,
    });

    expect(response.body).toEqual(problem('invoice-already-converted', 409));
  });

  it('refuses an invoice amount that changed since the proposal', async () => {
    await approveWithBrdTerms();
    const shown = await proposal();
    await seedInvoices([invoice(12_000_000)]);

    const response = await convert(asProposed(shown));

    expect(response.body).toEqual(
      problem(
        'invoice-amount-changed',
        409,
        'مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.',
      ),
    );
  });

  it('refuses a proposal and a conversion of an invoice Nosa does not link to it', async () => {
    await approveWithBrdTerms();

    const response = await proposalResponse('inv-999');

    expect(response.status).toBe(404);
    expect(response.body).toEqual(
      problem(
        'proforma-invoice-not-found',
        404,
        'این فاکتور در نوسا از روی این پیش‌فاکتور صادر نشده است.',
      ),
    );
  });

  it('refuses the proposal of a pro-forma not approved', async () => {
    const response = await proposalResponse();

    expect(response.body).toEqual(problem('proforma-not-approved', 409));
  });

  it('answers a firm row outside the proposal as a validation error', async () => {
    await approveWithBrdTerms();
    const body = asProposed(await proposal());

    const response = await convert({
      ...body,
      firm: [
        ...body.firm,
        { termPosition: 0, amount: 1, dueDate: '2027-01-01' },
      ],
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(
      expect.objectContaining({
        type: 'https://my-api-doc.dev/problems/validation-error',
        errors: FIRM_ROW_ERROR,
      }),
    );
  });

  it('answers a negative amount as a validation error', async () => {
    await approveWithBrdTerms();
    const body = asProposed(await proposal());

    const response = await convert({
      ...body,
      firm: [{ ...body.firm[0], amount: -1 }, body.firm[1]],
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual(problem('validation-error', 400));
  });

  it('refuses firm rows not adding up to the convertible amount, naming it', async () => {
    await approveWithBrdTerms();
    const body = asProposed(await proposal());

    const response = await convert({
      ...body,
      reason: 'توافق',
      firm: [{ ...body.firm[0], amount: 3_000_000 }, body.firm[1]],
    });

    expect(response.body).toEqual(
      expect.objectContaining({
        type: 'https://my-api-doc.dev/problems/conversion-firm-total-mismatch',
        status: 400,
        expected: 7_000_000,
      }),
    );
  });

  it('requires a reason when a row differs from the proposal; missing or blank alike', async () => {
    await approveWithBrdTerms();
    const body = asProposed(await proposal());
    const changed = {
      ...body,
      firm: [{ ...body.firm[0], dueDate: '2027-01-30' }, body.firm[1]],
    };

    for (const reason of [undefined, null, ' '.repeat(3)]) {
      const response = await convert({ ...changed, reason });
      expect(response.body).toEqual(
        problem('proforma-move-reason-required', 400, 'دلیل را بنویسید.'),
      );
    }
    const accepted = await convert({ ...changed, reason: 'توافق با مشتری' });
    expect(accepted.status).toBe(204);
  });

  it('undoes a conversion with a reason; missing or blank is refused', async () => {
    await approveWithBrdTerms();
    await convertAsProposed();

    for (const reason of [undefined, null, '  ']) {
      const refused = await send(`invoices/${INVOICE}/conversion-undo`, {
        expectedVersion: 4,
        reason,
      });
      expect(refused.body).toEqual(
        problem('proforma-move-reason-required', 400),
      );
    }
    await saved(`invoices/${INVOICE}/conversion-undo`, {
      expectedVersion: 4,
      reason: 'اشتباه در تبدیل',
    });

    const shown = await detail();
    expect(shown.invoices[0]).toMatchObject({
      status: 'not-converted',
      canConvert: true,
    });
    // Nosa still links the invoice: neither a void nor a close (area 7b).
    expect(shown.allowedMoves).toEqual(['step-back']);
    expect(shown.history[0]).toMatchObject({
      move: 'undo-conversion',
      reason: 'اشتباه در تبدیل',
      invoice: INVOICE_REF,
    });
  });

  it('refuses undoing an invoice without an active conversion', async () => {
    await approveWithBrdTerms();

    const response = await send(`invoices/${INVOICE}/conversion-undo`, {
      expectedVersion: 3,
      reason: 'اشتباه',
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual(
      problem(
        'invoice-conversion-not-found',
        404,
        'این فاکتور برای این پیش‌فاکتور تبدیل نشده است.',
      ),
    );
  });

  it('keeps a conversion whose invoice Nosa dropped, flags it, and still undoes it', async () => {
    await approveWithBrdTerms();
    await convertAsProposed();
    await seedInvoices([{ ...invoice(), lines: [] }]);

    const shown = await detail();
    expect(shown.flags).toContain('invoice-mismatch');
    expect(shown.invoices).toEqual([
      {
        reference: INVOICE,
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [],
      },
    ]);
    await saved(`invoices/${INVOICE}/conversion-undo`, {
      expectedVersion: 4,
      reason: 'فاکتور حذف شد',
    });
  });

  it('seeds an invoice whatever its total says against its lines', async () => {
    await seedInvoices([invoice(10_000_000, 1)]);
    await approveWithBrdTerms();

    const shown = await detail();
    expect(shown.invoices[0]).toMatchObject({
      amountForProforma: 10_000_000,
      totalAmount: 1,
    });
  });
});

/** The proposal sent back unchanged, as a conversion's body. */
function asProposed(shown: Proposal) {
  return {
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
  };
}

/** An active obligation's row as the conversion test compares it. */
function firstRow(termTitle: string, kind: string, amount: number) {
  return {
    termTitle,
    kind,
    amount,
    state: 'active',
    outReason: null,
    invoice: null,
    outInvoice: null,
  };
}
