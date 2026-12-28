import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  AppReceiptTriage,
  AppTriageDecision,
  AppTriageReceipt,
  ReceiptTriageGateway,
} from './receipt-triage-gateway';

const URL = '/api/finance/receipt-triage';

const RECEIPT: AppTriageReceipt = {
  receipt: 'rcp-520-1',
  voucherNumber: '520',
  date: '2026-12-15',
  detailCode: '02/1/002',
  customerName: 'الکتریک پارس',
  kind: 'cash',
  description: 'واریز به ملی 6007',
  chequeNumber: null,
  chequeDueDate: null,
  amount: 20000000,
  state: 'pending',
  reason: null,
  version: 3,
};

describe('ReceiptTriageGateway', () => {
  let gateway: ReceiptTriageGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ReceiptTriageGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the receipts in one state, of one day', () => {
    const answer: AppReceiptTriage = {
      rows: [RECEIPT],
      pendingTotal: { count: 1, amount: 20000000 },
    };
    let read: AppReceiptTriage | undefined;
    gateway.list({ state: 'all', date: '2026-12-15' }).subscribe((triage) => (read = triage));

    httpMock.expectOne({ method: 'GET', url: `${URL}?state=all&date=2026-12-15` }).flush(answer);

    expect(read).toEqual(answer);
  });

  // The API refuses an empty `date`.
  it('leaves the day out when there is none', () => {
    gateway.list({ state: 'pending', date: null }).subscribe();

    httpMock
      .expectOne({ method: 'GET', url: `${URL}?state=pending` })
      .flush({ rows: [], pendingTotal: { count: 0, amount: 0 } });
  });

  it('reads a receipt’s decisions, its detail code encoded', () => {
    const decisions: AppTriageDecision[] = [
      { by: 'یاشار', at: '2026-12-31T08:00:00.000Z', kind: 'to-sales', reason: null },
    ];
    let read: AppTriageDecision[] | undefined;
    gateway.history(RECEIPT).subscribe((history) => (read = history));

    const request = httpMock.expectOne(({ url }) => url === `${URL}/history`);
    expect(request.request.params.get('detailCode')).toBe('02/1/002');
    expect(request.request.params.get('receipt')).toBe('rcp-520-1');
    request.flush(decisions);

    expect(read).toEqual(decisions);
  });

  it('allocates a pending receipt to sales without a reason, one set aside with it', () => {
    gateway.allocateToSales(RECEIPT).subscribe();
    const plain = httpMock.expectOne({ method: 'POST', url: `${URL}/to-sales` });
    expect(plain.request.body).toEqual({
      detailCode: '02/1/002',
      receipt: 'rcp-520-1',
      version: 3,
    });
    plain.flush(null, { status: 204, statusText: 'No Content' });

    gateway.allocateToSales(RECEIPT, 'واریز بابت فروش بود').subscribe();
    const reasoned = httpMock.expectOne({ method: 'POST', url: `${URL}/to-sales` });
    expect(reasoned.request.body).toEqual({
      detailCode: '02/1/002',
      receipt: 'rcp-520-1',
      version: 3,
      reason: 'واریز بابت فروش بود',
    });
    reasoned.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('sets a receipt aside, with the reason', () => {
    gateway.setAside(RECEIPT, 'بابت خرید مس است').subscribe();

    const request = httpMock.expectOne({ method: 'POST', url: `${URL}/set-aside` });
    expect(request.request.body).toEqual({
      detailCode: '02/1/002',
      receipt: 'rcp-520-1',
      version: 3,
      reason: 'بابت خرید مس است',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});
