import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { INVOICE_WITH_TERMS } from '../../features/finance/testing/invoice-detail';
import { UNDECIDED_RETURN } from '../../features/finance/testing/return-part';
import { AppInvoiceDetail, AppSalesInvoice, InvoicesGateway } from './invoices-gateway';

const URL = '/api/finance/invoices';

describe('InvoicesGateway', () => {
  let gateway: InvoicesGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(InvoicesGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('lists the invoices in the API’s order, one Nosa no longer holds with nothing but its reference', () => {
    const items = [
      {
        reference: 'inv-10800',
        inNosa: true,
        number: '10800',
        date: '2026-12-24',
        customer: { detailCode: '02/5/700', name: 'پناهنده' },
        amount: 50000000,
        totalAmount: 60000000,
        status: 'without-terms',
        stillOwed: null,
        flags: [],
      },
      {
        reference: 'inv-10700',
        inNosa: false,
        number: null,
        date: null,
        customer: null,
        amount: null,
        totalAmount: null,
        status: 'with-terms',
        stillOwed: 7000000,
        flags: ['invoice-mismatch'],
      },
    ];
    let invoices: AppSalesInvoice[] | undefined;
    gateway.list().subscribe((value) => (invoices = value));
    httpMock.expectOne({ method: 'GET', url: URL }).flush({ items });

    expect(invoices).toEqual(items);
  });

  it('reads one invoice with its terms, obligations, history and the open pro-formas', () => {
    const body = {
      ...INVOICE_WITH_TERMS,
      openProformas: [{ proformaReference: 'k-1', proformaNumber: '1405090201', amount: 80000000 }],
      returns: [UNDECIDED_RETURN],
    };
    let invoice: AppInvoiceDetail | undefined;
    gateway.get('inv-10800').subscribe((value) => (invoice = value));
    httpMock.expectOne({ method: 'GET', url: `${URL}/inv-10800` }).flush(body);

    expect(invoice).toEqual(body);
  });

  it('saves terms with the version and the amount seen', () => {
    const terms = [
      {
        amountKind: 'remainder',
        amount: null,
        methods: ['cash'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 0,
      },
    ] as const;
    gateway
      .saveTerms({ reference: 'inv-10800', version: 3, amount: 50000000 }, terms, 'مشتری چک داد')
      .subscribe();

    const request = httpMock.expectOne({ method: 'PUT', url: `${URL}/inv-10800/settlement-terms` });
    expect(request.request.body).toEqual({
      expectedVersion: 3,
      expectedAmount: 50000000,
      reason: 'مشتری چک داد',
      terms,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('removes terms with the version seen and the reason', () => {
    gateway.removeTerms('inv-10800', 3, 'اشتباه ثبت شد').subscribe();

    const request = httpMock.expectOne({
      method: 'POST',
      url: `${URL}/inv-10800/settlement-terms-removal`,
    });
    expect(request.request.body).toEqual({ expectedVersion: 3, reason: 'اشتباه ثبت شد' });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});
