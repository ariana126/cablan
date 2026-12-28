import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DECIDED_RETURN,
  LOST_RETURN,
  UNDECIDED_RETURN,
} from '../../features/finance/testing/return-part';
import {
  AppCustomerAccount,
  AppCustomerAccountSummary,
  CustomerAccountsGateway,
} from './customer-accounts-gateway';

const SUMMARY = {
  detailCode: '02/1/002',
  name: 'الکتریک پارس',
  unallocated: 15000000,
  creditBalance: 0,
  firmOutstanding: 10000000,
  flags: ['unallocated-receipt'],
};

const RECEIPT_REF = {
  reference: 'rcp-520-1',
  label: 'دریافت سند 520',
  description: 'واریز به ملی 6007',
  inNosa: true,
};

const OBLIGATION_REF = {
  proformaReference: '20-1405090801',
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  obligationId: 'o-1',
  title: 'پیش‌پرداخت',
  opening: false,
  openingDueDate: null,
};

/** The account of «الکتریک پارس» with a line, a split cheque, an obligation, a settlement, history. */
const ACCOUNT = {
  ...SUMMARY,
  version: 3,
  openingCredit: 0,
  receipts: [
    {
      reference: 'chq-530-594227',
      kind: 'cheque',
      inNosa: true,
      date: '2026-12-17',
      voucherNumber: '530',
      description: null,
      cheque: {
        number: '594227',
        bank: null,
        dueDate: '2027-01-22',
        state: 'bounced',
        bouncedOn: '2027-01-24',
      },
      amount: 8000000,
      allocated: 0,
      toCredit: 0,
      unallocated: 8000000,
      flags: [],
      canAllocate: true,
      canMoveToCredit: true,
      canReturnToUnpaid: true,
      canAwaitCollection: true,
    },
    {
      reference: 'rcp-520-1',
      kind: 'cash',
      inNosa: true,
      date: '2026-12-15',
      voucherNumber: '520',
      description: 'واریز به ملی 6007',
      cheque: null,
      amount: 20000000,
      allocated: 13000000,
      toCredit: 0,
      unallocated: 7000000,
      flags: [],
      canAllocate: true,
      canMoveToCredit: true,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
  ],
  obligations: [
    {
      ...OBLIGATION_REF,
      amount: 30000000,
      dueDate: '2026-12-06',
      methods: ['cash'],
      settled: 13000000,
      released: 0,
      stillOwed: 17000000,
    },
  ],
  // Finance area 8.
  statement: {
    rows: [
      {
        ...OBLIGATION_REF,
        amount: 30000000,
        dueDate: '2026-12-06',
        methods: ['cash'],
        settled: 13000000,
        released: 0,
        stillOwed: 17000000,
        kind: 'firm',
        state: 'overdue',
        counted: false,
      },
    ],
    firm: { amount: 30000000, settled: 13000000, released: 0, stillOwed: 17000000, overdue: 9 },
    forecast: { amount: 5, settled: 0, released: 0, stillOwed: 5, overdue: 0 },
    invoicesWithoutTerms: { count: 2, amount: 15000000 },
  },
  settlements: [
    {
      id: 's-1',
      kind: 'allocation',
      amount: 13000000,
      at: '2026-12-31T05:30:00.000Z',
      by: 'فرهادی',
      receipt: RECEIPT_REF,
      obligation: OBLIGATION_REF,
      salesReturn: null,
    },
  ],
  returns: [],
  history: [
    {
      action: 'allocate',
      by: 'فرهادی',
      at: '2026-12-31T05:30:00.000Z',
      reason: null,
      amount: 13000000,
      receipt: RECEIPT_REF,
      obligation: OBLIGATION_REF,
      salesReturn: null,
      proforma: null,
    },
    {
      action: 'free-proforma',
      by: 'فرهادی',
      at: '2026-12-31T05:30:00.000Z',
      reason: 'مشتری سفارش را لغو کرد',
      amount: 14000000,
      receipt: null,
      obligation: null,
      salesReturn: null,
      proforma: { reference: '20-1405090801', number: null },
    },
  ],
};

const ACCOUNT_SEEN = { detailCode: '02/1/002', expectedVersion: 3 };

describe('CustomerAccountsGateway', () => {
  let gateway: CustomerAccountsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(CustomerAccountsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists the customer accounts in the order the API sends them', () => {
    let accounts: AppCustomerAccountSummary[] | undefined;
    gateway.list().subscribe((value) => (accounts = value));

    const nameless = { ...SUMMARY, detailCode: '02/5/700', name: null, flags: [] };
    httpMock
      .expectOne({ method: 'GET', url: '/api/finance/customer-accounts' })
      .flush({ items: [SUMMARY, nameless] });

    expect(accounts).toEqual([SUMMARY, nameless]);
  });

  it('reads one account by its detail code, the code sent as a query parameter', () => {
    let account: AppCustomerAccount | undefined;
    gateway.get('02/1/002').subscribe((value) => (account = value));

    const request = httpMock.expectOne(
      (req) => req.method === 'GET' && req.url === '/api/finance/customer-account',
    );
    expect(request.request.params.get('detailCode')).toBe('02/1/002');
    request.flush(ACCOUNT);

    expect(account).toEqual(ACCOUNT);
  });

  it('reads a receipt Nosa no longer holds with no kind, date, amount or cheque', () => {
    let account: AppCustomerAccount | undefined;
    gateway.get('02/1/002').subscribe((value) => (account = value));

    const gone = {
      reference: 'rcp-410-1',
      kind: null,
      inNosa: false,
      date: null,
      voucherNumber: null,
      description: null,
      cheque: null,
      amount: null,
      allocated: 9000000,
      toCredit: 0,
      unallocated: 0,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    };
    httpMock
      .expectOne((req) => req.url === '/api/finance/customer-account')
      .flush({ ...ACCOUNT, receipts: [gone] });

    expect(account?.receipts).toEqual([gone]);
  });

  // Finance area 7.
  it('reads the returns, and names the return behind a settlement and a history entry', () => {
    const salesReturn = {
      reference: 'ret-7811-1',
      number: '7811',
      invoice: { reference: 'inv-10412', number: '10412' },
    };
    const body = {
      ...ACCOUNT,
      flags: ['undecided-return', 'return-mismatch', 'return-before-start'],
      returns: [UNDECIDED_RETURN, DECIDED_RETURN, LOST_RETURN],
      settlements: [
        { ...ACCOUNT.settlements[0], id: 'r-1', kind: 'return', receipt: null, salesReturn },
        {
          ...ACCOUNT.settlements[0],
          id: 'r-2',
          kind: 'return-credit',
          receipt: null,
          obligation: null,
          salesReturn,
        },
      ],
      history: [
        {
          ...ACCOUNT.history[0],
          action: 'decide-return',
          receipt: null,
          obligation: null,
          salesReturn,
        },
      ],
    };
    let account: AppCustomerAccount | undefined;
    gateway.get('02/1/002').subscribe((value) => (account = value));
    httpMock.expectOne((req) => req.url === '/api/finance/customer-account').flush(body);

    expect(account).toEqual(body);
  });

  it('decides a return with the amount seen, each reduction, and what goes back to forecast', () => {
    const decision = {
      partReference: 'ret-7811-1',
      expectedAmount: 20000000,
      rows: [{ obligationId: 'o-2', amount: 7000000 }],
    };
    const forecast = { amount: 20000000, date: '2027-02-01', expectedProformaVersion: 9 };
    gateway.decideReturn(ACCOUNT_SEEN, { ...decision, forecast }).subscribe();
    gateway.decideReturn(ACCOUNT_SEEN, decision).subscribe();

    const requests = httpMock.match({
      method: 'POST',
      url: '/api/finance/customer-account/return-decisions',
    });
    expect(requests.map(({ request }) => request.body)).toEqual([
      { ...ACCOUNT_SEEN, ...decision, forecast },
      { ...ACCOUNT_SEEN, ...decision },
    ]);
    requests.forEach((request) => request.flush(null, { status: 204, statusText: 'No Content' }));
  });

  it('undoes a decision, with the pro-forma’s version only when it had made a forecast', () => {
    gateway.undoReturnDecision(ACCOUNT_SEEN, LOST_RETURN.decision!, 'اشتباه بود').subscribe();
    gateway.undoReturnDecision(ACCOUNT_SEEN, DECIDED_RETURN.decision!, 'اشتباه بود').subscribe();

    const requests = httpMock.match({
      method: 'POST',
      url: '/api/finance/customer-account/return-decision-undo',
    });
    expect(requests.map(({ request }) => request.body)).toEqual([
      { ...ACCOUNT_SEEN, decisionId: 'd-2', expectedProformaVersion: 9, reason: 'اشتباه بود' },
      { ...ACCOUNT_SEEN, decisionId: 'd-1', reason: 'اشتباه بود' },
    ]);
    requests.forEach((request) => request.flush(null, { status: 204, statusText: 'No Content' }));
  });

  it('allocates a receipt with the version seen and every row', () => {
    gateway
      .allocate(ACCOUNT_SEEN, 'rcp-520-1', [
        { proformaReference: '20-1405090801', obligationId: 'o-1', amount: 5000000 },
      ])
      .subscribe();

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/allocations',
    });
    expect(request.request.body).toEqual({
      detailCode: '02/1/002',
      expectedVersion: 3,
      receiptReference: 'rcp-520-1',
      rows: [{ proformaReference: '20-1405090801', obligationId: 'o-1', amount: 5000000 }],
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  // Finance area 3b: an invoice's own terms make obligations of the invoice, not of a pro-forma.
  it('reads an obligation of an invoice, and allocates to it by the invoice', () => {
    const ofInvoice = {
      proformaReference: null,
      proformaNumber: null,
      invoiceReference: 'inv-10800',
      invoiceNumber: '10800',
      obligationId: 'o-9',
      title: 'قسط 1 فاکتور 10800',
      opening: false,
      openingDueDate: null,
    };
    let account: AppCustomerAccount | undefined;
    gateway.get('02/1/002').subscribe((value) => (account = value));
    httpMock
      .expectOne((req) => req.url === '/api/finance/customer-account')
      .flush({
        ...ACCOUNT,
        obligations: [{ ...ACCOUNT.obligations[0], ...ofInvoice }],
        settlements: [{ ...ACCOUNT.settlements[0], obligation: ofInvoice }],
      });

    expect(account?.obligations[0]).toMatchObject(ofInvoice);
    expect(account?.settlements[0].obligation).toEqual(ofInvoice);

    const rows = [{ invoiceReference: 'inv-10800', obligationId: 'o-9', amount: 5000000 }];
    gateway.allocate(ACCOUNT_SEEN, 'rcp-520-1', rows).subscribe();
    const request = httpMock.expectOne('/api/finance/customer-account/allocations');
    expect(request.request.body.rows).toEqual(rows);
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('moves part of a receipt to the account’s credit', () => {
    gateway.moveToCredit(ACCOUNT_SEEN, 'rcp-520-1', 7000000).subscribe();

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/credit-moves',
    });
    expect(request.request.body).toEqual({
      ...ACCOUNT_SEEN,
      receiptReference: 'rcp-520-1',
      amount: 7000000,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('spends the account’s credit on obligations', () => {
    const rows = [{ proformaReference: '20-1405090801', obligationId: 'o-1', amount: 2000000 }];
    gateway.spendCredit(ACCOUNT_SEEN, rows).subscribe();

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/credit-spends',
    });
    expect(request.request.body).toEqual({ ...ACCOUNT_SEEN, rows });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it.each([
    ['allocation', '/api/finance/customer-account/allocation-undo', 'allocationId'],
    ['credit-move', '/api/finance/customer-account/credit-move-undo', 'creditMoveId'],
    ['credit-spend', '/api/finance/customer-account/credit-spend-undo', 'creditSpendId'],
  ] as const)('undoes a settlement of kind %s by its own route and id key', (kind, url, key) => {
    gateway.undo(ACCOUNT_SEEN, { kind, id: 's-1' }, 'مبلغ اشتباه وارد شد').subscribe();

    const request = httpMock.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      ...ACCOUNT_SEEN,
      [key]: 's-1',
      reason: 'مبلغ اشتباه وارد شد',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('returns a bounced cheque to unpaid, and leaves one awaiting collection, with the reason', () => {
    gateway.returnChequeToUnpaid(ACCOUNT_SEEN, 'chq-530-594227', 'مشتری نقد می‌دهد').subscribe();
    gateway.awaitCheque(ACCOUNT_SEEN, 'chq-530-594227', 'قول وصول داد').subscribe();

    for (const [url, reason] of [
      ['/api/finance/customer-account/cheque-returns', 'مشتری نقد می‌دهد'],
      ['/api/finance/customer-account/cheque-waits', 'قول وصول داد'],
    ]) {
      const request = httpMock.expectOne({ method: 'POST', url });
      expect(request.request.body).toEqual({
        ...ACCOUNT_SEEN,
        receiptReference: 'chq-530-594227',
        reason,
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
    }
  });

  it('sets the opening credit with the reason', () => {
    gateway.setOpeningCredit(ACCOUNT_SEEN, 25000000, 'مانده از سال قبل').subscribe();

    const request = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/opening-credit',
    });
    expect(request.request.body).toEqual({
      ...ACCOUNT_SEEN,
      amount: 25000000,
      reason: 'مانده از سال قبل',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('reads an opening obligation by its flag and due date (issue 193)', () => {
    let account: AppCustomerAccount | undefined;
    gateway.get('02/1/002').subscribe((read) => (account = read));
    httpMock
      .expectOne((request) => request.url === '/api/finance/customer-account')
      .flush({
        ...ACCOUNT,
        obligations: [
          {
            obligationId: 'oo-1',
            title: 'تعهد اولیه',
            opening: true,
            openingDueDate: '2027-01-05',
          },
        ],
      });

    expect(account?.obligations[0]).toMatchObject({
      proformaReference: null,
      invoiceReference: null,
      opening: true,
      openingDueDate: '2027-01-05',
    });
  });

  it('records opening obligations, and undoes one, with the version seen and the reason', () => {
    const rows = [{ amount: 4000000, dueDate: '2027-01-05' }];
    gateway.recordOpeningObligations(ACCOUNT_SEEN, rows, 'بابت حساب قبلی').subscribe();
    gateway.undoOpeningObligation(ACCOUNT_SEEN, 'oo-1', 'اشتباه بود').subscribe();

    const record = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/opening-obligations',
    });
    expect(record.request.body).toEqual({ ...ACCOUNT_SEEN, rows, reason: 'بابت حساب قبلی' });
    record.flush(null, { status: 204, statusText: 'No Content' });
    const undo = httpMock.expectOne({
      method: 'POST',
      url: '/api/finance/customer-account/opening-obligation-undo',
    });
    expect(undo.request.body).toEqual({
      ...ACCOUNT_SEEN,
      openingObligationId: 'oo-1',
      reason: 'اشتباه بود',
    });
    undo.flush(null, { status: 204, statusText: 'No Content' });
  });
});
