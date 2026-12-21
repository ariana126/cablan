import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppProforma, AppProformaDetail, ProformasGateway } from './proformas-gateway';

const PROFORMA = {
  reference: '20-1405091401',
  number: '1405091401',
  date: '2026-12-05',
  validUntil: null,
  customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
  finalAmount: 168520000,
  status: 'awaiting',
  approvalDate: null,
  flags: ['no-validity-date'],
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
        status: 'awaiting',
        approvalDate: null,
        flags: [],
      },
    ]);
  });

  it('carries each pro-forma’s status, approval date and flags as the API sends them', () => {
    let proformas: AppProforma[] | undefined;
    gateway.list().subscribe((value) => (proformas = value));

    httpMock.expectOne('/api/finance/proformas').flush({
      items: [
        {
          ...PROFORMA,
          status: 'approved',
          approvalDate: '2026-12-02',
          flags: ['expires-soon', 'no-detail-code'],
        },
      ],
    });

    expect(proformas?.[0]).toMatchObject({
      status: 'approved',
      approvalDate: '2026-12-02',
      flags: ['expires-soon', 'no-detail-code'],
    });
  });

  describe('one pro-forma', () => {
    const MOVE = {
      move: 'approve',
      fromStatus: 'awaiting',
      toStatus: 'approved',
      by: 'فرهادی',
      at: '2026-12-02T06:30:00.000Z',
      reason: null,
      approvalDate: '2026-12-01',
    };

    it('reads it by reference, with the moves allowed now and its history newest first', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('20-1405091401').subscribe((value) => (detail = value));

      httpMock
        .expectOne({ method: 'GET', url: '/api/finance/proformas/20-1405091401' })
        .flush({ ...PROFORMA, allowedMoves: ['step-back', 'void', 'close'], history: [MOVE] });

      expect(detail).toEqual({
        ...PROFORMA,
        allowedMoves: ['step-back', 'void', 'close'],
        history: [MOVE],
        // Area 2's fields, absent from this answer, read as nothing recorded.
        version: 0,
        nosaPaymentMethod: null,
        nosaDescription: null,
        settlementTerms: null,
        deliveries: [],
        obligations: [],
      });
    });

    it('fills what a detail leaves out — never undefined', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      httpMock.expectOne('/api/finance/proformas/r1').flush({ reference: 'r1', history: [{}] });

      expect(detail?.allowedMoves).toEqual([]);
      expect(detail?.history).toEqual([
        {
          move: 'approve',
          fromStatus: 'awaiting',
          toStatus: 'awaiting',
          by: '',
          at: '',
          reason: null,
          approvalDate: null,
        },
      ]);
    });

    it('approves it with the status the visitor saw and the day picked', () => {
      let done = false;
      gateway.approve('r1', 'awaiting', '2026-12-01').subscribe({ complete: () => (done = true) });

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/finance/proformas/r1/approval',
      });
      expect(request.request.body).toEqual({
        expectedStatus: 'awaiting',
        approvalDate: '2026-12-01',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(done).toBe(true);
    });

    it('reads its settlement terms, deliveries, obligations, version and Nosa’s payment text', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      const terms = {
        terms: [
          {
            title: 'پیش‌پرداخت',
            prepayment: true,
            amountKind: 'percentage',
            amount: 30,
            resolvedAmount: 49776000,
            methods: ['cash'],
            dueBasis: 'after-approval',
            dueDate: null,
            dueDays: 3,
            deliveryNumber: null,
            dueOn: '2026-12-13',
          },
        ],
        total: 49776000,
        finalAmount: 165920000,
        complete: false,
      };
      const deliveries = [{ number: 1, date: null, note: 'مرحله اول' }];
      const obligations = [
        {
          termTitle: 'پیش‌پرداخت',
          kind: 'firm',
          amount: 49776000,
          dueDate: '2026-12-13',
          methods: ['cash'],
          state: 'out',
          outReason: 'terms-changed',
          outAt: '2026-12-14T06:30:00.000Z',
        },
      ];
      httpMock.expectOne('/api/finance/proformas/r1').flush({
        ...PROFORMA,
        flags: ['incomplete-terms'],
        allowedMoves: [],
        history: [{ ...MOVE, move: 'register-terms', reason: 'به درخواست مشتری' }],
        version: 4,
        nosaPaymentMethod: '۳۰ درصد پیش پرداخت',
        nosaDescription: null,
        settlementTerms: terms,
        deliveries,
        obligations,
      });

      expect(detail).toMatchObject({
        flags: ['incomplete-terms'],
        version: 4,
        nosaPaymentMethod: '۳۰ درصد پیش پرداخت',
        nosaDescription: null,
        settlementTerms: terms,
        deliveries,
        obligations,
      });
      expect(detail?.history[0].move).toBe('register-terms');
    });

    it('reads no terms as null and no deliveries or obligations as empty', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      httpMock.expectOne('/api/finance/proformas/r1').flush({ reference: 'r1' });

      expect(detail).toMatchObject({
        version: 0,
        nosaPaymentMethod: null,
        nosaDescription: null,
        settlementTerms: null,
        deliveries: [],
        obligations: [],
      });
    });

    it('saves its terms with the version the visitor saw and the reason', () => {
      const term = {
        prepayment: false,
        amountKind: 'remainder',
        amount: null,
        methods: ['cheque'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 30,
        deliveryNumber: 1,
      } as const;
      let done = false;
      gateway
        .saveSettlementTerms('r1', 3, [term], 'به درخواست مشتری')
        .subscribe({ complete: () => (done = true) });

      const request = httpMock.expectOne({
        method: 'PUT',
        url: '/api/finance/proformas/r1/settlement-terms',
      });
      expect(request.request.body).toEqual({
        expectedVersion: 3,
        reason: 'به درخواست مشتری',
        terms: [term],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      expect(done).toBe(true);
    });

    it('saves its delivery schedule with the version the visitor saw, no reason while awaiting', () => {
      const deliveries = [
        { number: 1, date: '2026-12-26', note: null },
        { number: 3, date: null, note: 'مرحله دوم' },
      ];
      gateway.saveDeliveries('r1', 0, deliveries, null).subscribe();

      const request = httpMock.expectOne({
        method: 'PUT',
        url: '/api/finance/proformas/r1/deliveries',
      });
      expect(request.request.body).toEqual({ expectedVersion: 0, reason: null, deliveries });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });

    it.each([
      ['step-back', 'step-back'],
      ['void', 'voiding'],
      ['close', 'closure'],
      ['reopen', 'reopening'],
    ] as const)('makes the %s move on its own route, with the reason', (move, route) => {
      gateway.moveWithReason('r1', move, 'approved', 'مشتری منصرف شد').subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: `/api/finance/proformas/r1/${route}`,
      });
      expect(request.request.body).toEqual({
        expectedStatus: 'approved',
        reason: 'مشتری منصرف شد',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });
  });
});
