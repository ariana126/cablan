import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppSalesPlan, AppSalesPlanQuery, SalesPlanGateway } from './sales-plan-gateway';

const PLAN: AppSalesPlan = {
  by: 'day',
  from: '2026-12-22',
  to: '2026-12-22',
  dataUntil: '2027-02-24',
  rows: [
    {
      from: '2026-12-22',
      to: '2026-12-22',
      received: 0,
      cheques: 8000000,
      firm: 0,
      forecast: 0,
      unallocated: 8000000,
    },
  ],
  totals: { received: 0, cheques: 8000000, firm: 0, forecast: 0, unallocated: 8000000 },
  entries: [
    {
      column: 'cheques',
      date: '2026-12-22',
      amount: 8000000,
      unallocated: 8000000,
      customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      title: 'چک 594227',
      chequeState: 'passed-on',
      proformaReference: null,
      invoiceReference: null,
    },
  ],
  decisions: [
    {
      kind: 'proforma-missing',
      dueDate: null,
      amount: 4000000,
      customer: null,
      title: 'پیش‌فاکتور 20-1',
      proformaReference: null,
      invoiceReference: null,
    },
    // Area 3b.
    {
      kind: 'sales-invoice-mismatch',
      dueDate: null,
      amount: 50000000,
      customer: null,
      title: 'فاکتور inv-10800',
      proformaReference: null,
      invoiceReference: 'inv-10800',
    },
  ],
  waiting: { unallocated: 8000000, credit: 0 },
  invoicesWithoutTerms: { count: 2, amount: 60000000 },
  customers: [{ detailCode: '02/1/002', name: null }],
};

describe('SalesPlanGateway', () => {
  let gateway: SalesPlanGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(SalesPlanGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function ask(query: AppSalesPlanQuery, body: object): { url: string; plan: AppSalesPlan } {
    let plan: AppSalesPlan | undefined;
    gateway.plan(query).subscribe((answer) => (plan = answer));
    const request = httpMock.expectOne((candidate) => candidate.url === '/api/finance/sales-plan');
    request.flush(body);
    return { url: request.request.urlWithParams, plan: plan! };
  }

  it('leaves what was not chosen off the request', () => {
    const { url } = ask({ by: 'month', from: null, to: null, detailCode: null }, PLAN);

    expect(url).toBe('/api/finance/sales-plan?by=month');
  });

  it('sends the period, the range and the customer chosen', () => {
    const { url } = ask(
      { by: 'day', from: '2026-12-22', to: '2026-12-31', detailCode: '02/1/002' },
      PLAN,
    );

    expect(url).toBe(
      '/api/finance/sales-plan?by=day&from=2026-12-22&to=2026-12-31&detailCode=02/1/002',
    );
  });

  it('answers the plan as the API gives it', () => {
    const { plan } = ask({ by: 'day', from: null, to: null, detailCode: null }, PLAN);

    expect(plan).toEqual(PLAN);
  });
});
