import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppFollowUp, FollowUpsGateway } from './follow-ups-gateway';

const ITEMS: AppFollowUp[] = [
  {
    kind: 'invoice-to-convert',
    date: '2026-12-23',
    amount: 20000000,
    customer: { detailCode: '02/1/002', name: null },
    title: 'فاکتور 10347 · 1405090801',
    proformaReference: '20-1',
    invoiceReference: null,
  },
  {
    kind: 'proforma-missing',
    date: null,
    amount: 0,
    customer: null,
    title: 'پیش‌فاکتور 20-9',
    proformaReference: null,
    invoiceReference: null,
  },
];

describe('FollowUpsGateway', () => {
  let gateway: FollowUpsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(FollowUpsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads every item in the API’s order', () => {
    let answer: readonly AppFollowUp[] | undefined;
    gateway.list().subscribe((items) => (answer = items));

    httpMock.expectOne({ method: 'GET', url: '/api/finance/follow-ups' }).flush({ items: ITEMS });

    expect(answer).toEqual(ITEMS);
  });
});
