import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { UNDECIDED_RETURN } from '../../features/finance/testing/return-part';
import {
  AppConversionProposal,
  AppLinkCandidate,
  AppProforma,
  AppProformaDetail,
  AppProformaLines,
  ProformasGateway,
} from './proformas-gateway';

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
  invoiceCount: 2,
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

  it('reads a pro-forma’s lines, filling what a response leaves out', () => {
    let lines: AppProformaLines | undefined;
    gateway.lines('r1').subscribe((value) => (lines = value));
    const line = {
      kind: 'goods',
      goodsCode: '101',
      title: 'کابل افشان',
      quantity: '12.5',
      unit: 'متر',
      unitPrice: 100000,
      discount: 1,
      tax: 2,
      fare: 3,
      amount: 1250004,
    };

    httpMock
      .expectOne({ method: 'GET', url: '/api/finance/proformas/r1/lines' })
      .flush({ items: [line, { kind: 'adjustment', title: 'کرایه' }], total: 1250004 });

    expect(lines).toEqual({
      items: [
        line,
        {
          kind: 'adjustment',
          goodsCode: null,
          title: 'کرایه',
          quantity: null,
          unit: null,
          unitPrice: null,
          discount: 0,
          tax: 0,
          fare: 0,
          amount: 0,
        },
      ],
      total: 1250004,
    });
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
        invoiceCount: 0,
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
      invoice: null,
      salesReturn: null,
      linkedProforma: null,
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
        // Area 7b's, likewise.
        endings: { void: null, close: null },
        link: null,
        linkedFrom: [],
        canLink: false,
        termsProposal: null,
        // Area 2's fields, absent from this answer, read as nothing recorded.
        version: 0,
        nosaPaymentMethod: null,
        nosaDescription: null,
        settlementTerms: null,
        deliveries: [],
        obligations: [],
        invoices: [],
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
          invoice: null,
          salesReturn: null,
          linkedProforma: null,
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
          id: 'o1',
          termTitle: 'پیش‌پرداخت',
          kind: 'firm',
          amount: 49776000,
          dueDate: '2026-12-13',
          methods: ['cash'],
          state: 'out',
          outReason: 'terms-changed',
          outAt: '2026-12-14T06:30:00.000Z',
          invoice: null,
          outInvoice: null,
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
        invoices: [],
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

  describe('changes of agreement (finance area 7b)', () => {
    it.each([
      ['void', 'voiding'],
      ['close', 'closure'],
    ] as const)('sends what the %s was shown to do with it', (move, route) => {
      const seen = { toCredit: 14000000, released: 24000000 };
      gateway.moveWithReason('r1', move, 'approved', 'مشتری منصرف شد', seen).subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: `/api/finance/proformas/r1/${route}`,
      });
      expect(request.request.body).toEqual({
        expectedStatus: 'approved',
        reason: 'مشتری منصرف شد',
        expectedToCredit: 14000000,
        expectedReleased: 24000000,
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });

    it('sends 0, never null, when nothing was shown', () => {
      gateway.moveWithReason('r1', 'void', 'awaiting', 'مشتری منصرف شد', null).subscribe();

      const request = httpMock.expectOne('/api/finance/proformas/r1/voiding');
      expect(request.request.body).toMatchObject({ expectedToCredit: 0, expectedReleased: 0 });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });

    it('reads what an ending does, its links, whether it can be linked and the proposed terms', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      const endings = {
        void: { blockedBy: 'converted-invoices', released: 0, toCredit: 0, rows: [] },
        close: {
          blockedBy: null,
          released: 24000000,
          toCredit: 14000000,
          rows: [
            { obligationId: 'o1', title: 'پیش‌پرداخت', released: 24000000, toCredit: 14000000 },
          ],
        },
      };
      const link = {
        kind: 'add-on',
        reference: 'r0',
        number: '1405090801',
        status: 'approved',
        holder: 'r1',
        holderVersion: 3,
        reason: null,
        by: 'فرهادی',
        at: '2026-12-31T05:30:00.000Z',
      };
      const replacedBy = { ...link, kind: 'replacement', reference: 'r9', number: null };
      const termsProposal = {
        fromNumber: '1405090801',
        terms: [
          {
            prepayment: true,
            amountKind: 'fixed',
            amount: 24000000,
            methods: ['cash'],
            dueBasis: 'date',
            dueDate: null,
            dueDays: null,
            deliveryNumber: null,
          },
        ],
      };
      const linkedProforma = { reference: 'r9', number: null };
      httpMock.expectOne('/api/finance/proformas/r1').flush({
        ...PROFORMA,
        endings,
        link,
        linkedFrom: [replacedBy],
        canLink: true,
        termsProposal,
        history: [{ move: 'void', linkedProforma }],
        obligations: [{ id: 'o1', kind: 'firm', released: 24000000 }, { id: 'o2' }],
      });

      expect(detail).toMatchObject({
        endings,
        link,
        linkedFrom: [replacedBy],
        canLink: true,
        termsProposal,
      });
      expect(detail?.history[0].linkedProforma).toEqual(linkedProforma);
      expect(detail?.obligations.map(({ released }) => released)).toEqual([24000000, null]);
    });

    it('lists the pro-formas it can be linked to, in the API’s order', () => {
      let candidates: readonly AppLinkCandidate[] | undefined;
      gateway.linkCandidates('r1').subscribe((value) => (candidates = value));

      const items = [
        {
          reference: 'r2',
          number: '1405091801',
          date: '2026-12-09',
          finalAmount: 60000000,
          status: 'awaiting',
          replacement: {
            endsAs: 'void',
            ending: { blockedBy: null, released: 0, toCredit: 0, rows: [] },
            refusal: null,
          },
          addOn: { refusal: 'circular' },
        },
        {
          reference: 'r3',
          number: '1405090801',
          date: '2026-11-29',
          finalAmount: 100000000,
          status: 'void',
          replacement: { endsAs: null, ending: null, refusal: 'already-replaced' },
          addOn: { refusal: 'void' },
        },
      ];
      httpMock
        .expectOne({ method: 'GET', url: '/api/finance/proformas/r1/link-candidates' })
        .flush({ items });

      expect(candidates).toEqual(items);
    });

    it('links it to another as given', () => {
      const link = {
        kind: 'replacement',
        targetReference: 'r0',
        expectedVersion: 2,
        expectedTargetStatus: 'approved',
        expectedToCredit: 14000000,
        expectedReleased: 24000000,
        reason: 'تغییر سایز کابل',
      } as const;
      gateway.link('r1', link).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/finance/proformas/r1/link' });
      expect(request.request.body).toEqual(link);
      request.flush(null, { status: 204, statusText: 'No Content' });
    });

    it('removes a link from the pro-forma that holds it, with its version', () => {
      gateway.removeLink('r9', 4, 'اشتباه انتخاب شد').subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/finance/proformas/r9/link-removal',
      });
      expect(request.request.body).toEqual({ expectedVersion: 4, reason: 'اشتباه انتخاب شد' });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });
  });

  describe('invoices and their conversion (finance area 3)', () => {
    const INVOICE = {
      reference: 'inv-10347',
      number: '10347',
      date: '2026-12-23',
      amountForProforma: 20000000,
      totalAmount: 24000000,
      linked: true,
      status: 'not-converted',
      canConvert: true,
      canUndo: false,
      returns: [UNDECIDED_RETURN],
    };

    it('reads the invoices Nosa links to the pro-forma, and where each obligation came from', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      const unlinked = {
        ...INVOICE,
        reference: 'inv-10301',
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [],
      };
      httpMock.expectOne('/api/finance/proformas/r1').flush({
        ...PROFORMA,
        flags: ['invoice-to-convert', 'invoice-mismatch'],
        invoices: [INVOICE, unlinked],
        obligations: [
          {
            id: 'o2',
            termTitle: 'قسط 1',
            kind: 'firm',
            amount: 7000000,
            dueDate: '2027-01-22',
            methods: ['cheque'],
            state: 'active',
            outReason: null,
            outAt: null,
            invoice: { reference: 'inv-10301', number: null },
            outInvoice: null,
          },
        ],
        history: [
          {
            move: 'convert-invoice',
            fromStatus: 'approved',
            toStatus: 'approved',
            by: 'فرهادی',
            at: '2026-12-24T06:30:00.000Z',
            reason: null,
            approvalDate: null,
            invoice: { reference: 'inv-10301', number: '10301' },
          },
        ],
      });

      expect(detail?.flags).toEqual(['invoice-to-convert', 'invoice-mismatch']);
      expect(detail?.invoices).toEqual([INVOICE, unlinked]);
      expect(detail?.obligations[0]).toMatchObject({
        id: 'o2',
        invoice: { reference: 'inv-10301', number: null },
        outInvoice: null,
      });
      expect(detail?.history[0].invoice).toEqual({ reference: 'inv-10301', number: '10301' });
      expect(detail?.history[0].salesReturn).toBeNull();
    });

    // Finance area 7.
    it('names the return behind a history entry, and the number of one that settled an obligation', () => {
      const salesReturn = {
        reference: 'ret-7811-1',
        number: null,
        invoice: { reference: 'inv-10412', number: '10412' },
      };
      const settlement = {
        id: 's3',
        kind: 'return',
        amount: 7000000,
        accountDetailCode: '02/1/002',
        receipt: null,
        returnNumber: '7811',
      };
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));
      httpMock.expectOne('/api/finance/proformas/r1').flush({
        ...PROFORMA,
        obligations: [{ id: 'o1', kind: 'firm', settlements: [settlement] }],
        history: [{ move: 'decide-return', salesReturn }],
      });

      expect(detail?.obligations[0].settlements).toEqual([settlement]);
      expect(detail?.history[0]).toMatchObject({ move: 'decide-return', salesReturn });
    });

    it('reads what settles each firm obligation, and nothing of the kind for a forecast (area 4)', () => {
      let detail: AppProformaDetail | undefined;
      gateway.get('r1').subscribe((value) => (detail = value));

      const receipt = {
        reference: 'rcp-520-1',
        label: 'دریافت سند 520',
        description: 'واریز به ملی 6007',
        inNosa: true,
      };
      const obligation = {
        id: 'o1',
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 30000000,
        dueDate: '2026-12-06',
        methods: ['cash'],
        state: 'active',
        outReason: null,
        outAt: null,
        invoice: null,
        outInvoice: null,
      };
      httpMock.expectOne('/api/finance/proformas/r1').flush({
        ...PROFORMA,
        flags: ['customer-mismatch'],
        obligations: [
          {
            ...obligation,
            settled: 18000000,
            stillOwed: 12000000,
            settlements: [
              {
                id: 's1',
                kind: 'allocation',
                amount: 13000000,
                accountDetailCode: '02/1/002',
                receipt,
              },
              {
                id: 's2',
                kind: 'credit-spend',
                amount: 5000000,
                accountDetailCode: '02/1/002',
                receipt: null,
              },
            ],
          },
          {
            ...obligation,
            id: 'o2',
            kind: 'forecast',
            settled: null,
            stillOwed: null,
            settlements: [],
          },
          // A read from before area 4 carries none of the three.
          { ...obligation, id: 'o3' },
        ],
      });

      expect(detail?.flags).toEqual(['customer-mismatch']);
      expect(detail?.obligations[0]).toMatchObject({
        settled: 18000000,
        stillOwed: 12000000,
        settlements: [
          {
            id: 's1',
            kind: 'allocation',
            amount: 13000000,
            accountDetailCode: '02/1/002',
            receipt,
          },
          {
            id: 's2',
            kind: 'credit-spend',
            amount: 5000000,
            accountDetailCode: '02/1/002',
            receipt: null,
          },
        ],
      });
      expect(detail?.obligations[1]).toMatchObject({
        settled: null,
        stillOwed: null,
        settlements: [],
      });
      expect(detail?.obligations[2]).toMatchObject({
        settled: null,
        stillOwed: null,
        settlements: [],
      });
    });

    it('reads an invoice’s conversion proposal', () => {
      let proposal: AppConversionProposal | undefined;
      gateway.conversionProposal('r1', 'inv-10347').subscribe((value) => (proposal = value));

      const body = {
        invoice: {
          reference: 'inv-10347',
          number: '10347',
          date: '2026-12-23',
          amountForProforma: 20000000,
          totalAmount: 24000000,
        },
        prepaymentShare: 6000000,
        prepaymentShareLeft: 30000000,
        convertible: 14000000,
        firm: [
          {
            termPosition: 2,
            termTitle: 'قسط 1',
            amount: 7000000,
            dueDate: '2027-01-22',
            methods: ['cheque'],
          },
        ],
        shrinks: [
          {
            obligationId: 'o3',
            termTitle: 'قسط 1',
            currentAmount: 35000000,
            shrink: 7000000,
            remainingAmount: 28000000,
            remainderDueDate: '2027-01-25',
          },
        ],
        shrinkTotal: 14000000,
        surplus: 0,
        version: 7,
      };
      httpMock
        .expectOne({
          method: 'GET',
          url: '/api/finance/proformas/r1/invoices/inv-10347/conversion-proposal',
        })
        .flush(body);

      expect(proposal).toEqual(body);
    });

    it('converts an invoice with the version and invoice amount seen, every row and the reason', () => {
      let done = false;
      const input = {
        expectedVersion: 7,
        expectedInvoiceAmount: 20000000,
        reason: 'مشتری قسط اول را بیشتر می دهد',
        firm: [{ termPosition: 2, amount: 7000000, dueDate: '2027-01-22' }],
        shrinks: [{ obligationId: 'o3', shrink: 7000000, remainderDueDate: '2027-01-25' }],
      };
      gateway.convertInvoice('r1', 'inv-10347', input).subscribe({ complete: () => (done = true) });

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/finance/proformas/r1/invoices/inv-10347/conversion',
      });
      expect(request.request.body).toEqual(input);
      request.flush(null, { status: 204, statusText: 'No Content' });
      expect(done).toBe(true);
    });

    it('converts without a reason when none is given — the key left out', () => {
      gateway
        .convertInvoice('r1', 'inv-10347', {
          expectedVersion: 7,
          expectedInvoiceAmount: 20000000,
          firm: [],
          shrinks: [],
        })
        .subscribe();

      const request = httpMock.expectOne('/api/finance/proformas/r1/invoices/inv-10347/conversion');
      expect('reason' in request.request.body).toBe(false);
      request.flush(null, { status: 204, statusText: 'No Content' });
    });

    it('undoes a conversion with the version seen and the reason', () => {
      gateway.undoConversion('r1', 'inv-10347', 8, 'فاکتور اشتباه بود').subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/finance/proformas/r1/invoices/inv-10347/conversion-undo',
      });
      expect(request.request.body).toEqual({ expectedVersion: 8, reason: 'فاکتور اشتباه بود' });
      request.flush(null, { status: 204, statusText: 'No Content' });
    });
  });
});
