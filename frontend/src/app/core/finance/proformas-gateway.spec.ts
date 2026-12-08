import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppProforma, ProformasGateway } from './proformas-gateway';

const PROFORMA = {
  reference: '20-1405091401',
  number: '1405091401',
  date: '2026-12-05',
  validUntil: null,
  customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
  finalAmount: 168520000,
};

describe('ProformasGateway', () => {
  let gateway: ProformasGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(ProformasGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists the pro-formas in the order the API sends them', () => {
    let proformas: AppProforma[] | undefined;
    gateway.list().subscribe((value) => (proformas = value));

    const second = { ...PROFORMA, reference: '20-1405090801', number: '1405090801' };
    httpMock
      .expectOne({ method: 'GET', url: '/api/finance/proformas' })
      .flush({ items: [PROFORMA, second] });

    expect(proformas).toEqual([PROFORMA, second]);
  });

  it('keeps a customer that matches no detail account as unknown, both halves null', () => {
    let proformas: AppProforma[] | undefined;
    gateway.list().subscribe((value) => (proformas = value));

    httpMock
      .expectOne('/api/finance/proformas')
      .flush({ items: [{ ...PROFORMA, customer: { detailCode: null, name: null } }] });

    expect(proformas?.[0].customer).toEqual({ detailCode: null, name: null });
  });

  it('fills what a response leaves out — never undefined', () => {
    let proformas: AppProforma[] | undefined;
    gateway.list().subscribe((value) => (proformas = value));

    httpMock.expectOne('/api/finance/proformas').flush({ items: [{ reference: 'r1' }] });

    expect(proformas).toEqual([
      {
        reference: 'r1',
        number: '',
        date: '',
        validUntil: null,
        customer: { detailCode: null, name: null },
        finalAmount: 0,
      },
    ]);
  });
});
