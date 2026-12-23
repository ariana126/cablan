import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppChequeList, ChequesGateway } from './cheques-gateway';

const LIST: AppChequeList = {
  receivedFrom: '2026-10-23',
  today: '2026-12-31',
  mismatchedLines: { count: 1, amount: 10000000 },
  items: [
    {
      reference: 'chq-530-594227',
      number: '594227',
      customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      receivedOn: '2026-12-17',
      dueDate: '2027-01-22',
      amount: 8000000,
      unallocated: 0,
      state: 'bounced',
      bouncedOn: '2026-12-23',
      setAside: false,
      flag: 'bounced-cheque',
    },
  ],
};

describe('ChequesGateway', () => {
  let gateway: ChequesGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ChequesGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the received cheques with what the list leaves out', () => {
    let answer: AppChequeList | undefined;
    gateway.list().subscribe((list) => (answer = list));

    httpMock.expectOne({ method: 'GET', url: '/api/finance/cheques' }).flush(LIST);

    expect(answer).toEqual(LIST);
  });
});
