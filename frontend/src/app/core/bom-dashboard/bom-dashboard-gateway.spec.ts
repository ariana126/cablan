import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BomDashboardGateway } from './bom-dashboard-gateway';

describe('BomDashboardGateway', () => {
  let gateway: BomDashboardGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(BomDashboardGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('the shift filter', () => {
    const shifts = [
      { date: '1403/04/01', name: 'صبح' },
      { date: '1403/05/01', name: 'صبح' },
    ];

    it.each([
      ['its shifts', shifts],
      ['an empty list, which matches nothing', []],
    ])('sends %s for the products and for one product’s daily BOMs alike', (_what, chosen) => {
      gateway.products({ shifts: chosen }).subscribe();
      const products = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(products.request.body).toEqual({ shifts: chosen });
      products.flush({ items: [] });

      gateway.dailyBoms('p1', { shifts: chosen }).subscribe();
      const dailyBoms = httpMock.expectOne({
        method: 'POST',
        url: '/api/boms/dashboard/p1/daily-boms',
      });
      expect(dailyBoms.request.body).toEqual({ shifts: chosen });
      dailyBoms.flush({ items: [] });
    });

    it('is left out while it is unset', () => {
      gateway.products({ shifts: undefined }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).not.toHaveProperty('shifts');
      request.flush({ items: [] });
    });
  });

  describe('products', () => {
    it('requests the product list with no range key at all when none is given', () => {
      gateway.products().subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({});
      expect(Object.prototype.hasOwnProperty.call(request.request.body, 'from')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(request.request.body, 'to')).toBe(false);

      request.flush({ items: [] });
    });

    it('sends the from-only range, omitting the to field entirely', () => {
      gateway.products({ from: '2026-06-21T00:00:00.000Z' }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({ from: '2026-06-21T00:00:00.000Z' });
      expect(Object.prototype.hasOwnProperty.call(request.request.body, 'to')).toBe(false);

      request.flush({ items: [] });
    });

    it('sends a full range and maps the response items', () => {
      let result: unknown;
      gateway
        .products({
          from: '2026-06-21T00:00:00.000Z',
          to: '2026-06-26T00:00:00.000Z',
        })
        .subscribe((value) => (result = value));

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({
        from: '2026-06-21T00:00:00.000Z',
        to: '2026-06-26T00:00:00.000Z',
      });

      request.flush({
        items: [
          {
            productId: 'p1',
            productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
            dailyBomCount: 4,
            lastRegisteredAt: '2026-06-22T04:00:00.000Z',
          },
        ],
      });

      expect(result).toEqual({
        items: [
          {
            productId: 'p1',
            productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
            dailyBomCount: 4,
            lastRegisteredAt: '2026-06-22T04:00:00.000Z',
          },
        ],
      });
    });

    it('defaults every field on a row and an empty list when the response carries none', () => {
      let result: unknown;
      gateway.products().subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' }).flush({});

      expect(result).toEqual({ items: [] });
    });

    it('sends the approval filters alongside the range, an empty list kept as "match nothing"', () => {
      gateway
        .products({
          from: '2026-06-21T00:00:00.000Z',
          approvalStatuses: ['pending'],
          reviewers: [],
        })
        .subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({
        from: '2026-06-21T00:00:00.000Z',
        approvalStatuses: ['pending'],
        reviewers: [],
      });

      request.flush({ items: [] });
    });

    it('omits an approval filter left undefined', () => {
      gateway.products({ reviewers: ['مصطفی', ''] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({ reviewers: ['مصطفی', ''] });
      expect(Object.prototype.hasOwnProperty.call(request.request.body, 'approvalStatuses')).toBe(
        false,
      );

      request.flush({ items: [] });
    });
    it('sends the number searches trimmed, with Persian digits as Latin ones', () => {
      gateway.products({ orderNumber: '  ORD-۲۰ ', trackingNumber: 'trk-6' }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({ orderNumber: 'ORD-20', trackingNumber: 'trk-6' });

      request.flush({ items: [] });
    });

    it('omits a number search that is blank or only spaces', () => {
      gateway.products({ orderNumber: '', trackingNumber: '   ' }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard' });
      expect(request.request.body).toEqual({});

      request.flush({ items: [] });
    });
  });

  describe('dailyBoms', () => {
    it("sends the number searches on a product's daily-BOM list", () => {
      gateway.dailyBoms('p1', { orderNumber: 'ORD', trackingNumber: '۶۰۰' }).subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/boms/dashboard/p1/daily-boms',
      });
      expect(request.request.body).toEqual({ orderNumber: 'ORD', trackingNumber: '600' });

      request.flush({ items: [] });
    });

    it("sends the approval filters on a product's daily-BOM list", () => {
      gateway.dailyBoms('p1', { approvalStatuses: ['approved'], reviewers: ['مصطفی'] }).subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/boms/dashboard/p1/daily-boms',
      });
      expect(request.request.body).toEqual({
        approvalStatuses: ['approved'],
        reviewers: ['مصطفی'],
      });

      request.flush({ items: [] });
    });

    it('requests a product daily-BOM list with no range key at all when none is given', () => {
      gateway.dailyBoms('p1').subscribe();

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/boms/dashboard/p1/daily-boms',
      });
      expect(request.request.body).toEqual({});

      request.flush({ items: [] });
    });

    it('sends a range and maps each daily BOM by order number, with its tracking number, approval, edit details, line ids and each line against its standard', () => {
      let result: unknown;
      gateway
        .dailyBoms('p1', {
          from: '2026-06-21T00:00:00.000Z',
          to: '2026-06-26T00:00:00.000Z',
        })
        .subscribe((value) => (result = value));

      const request = httpMock.expectOne({
        method: 'POST',
        url: '/api/boms/dashboard/p1/daily-boms',
      });
      expect(request.request.body).toEqual({
        from: '2026-06-21T00:00:00.000Z',
        to: '2026-06-26T00:00:00.000Z',
      });

      request.flush({
        items: [
          {
            id: 'bom-1',
            orderNumber: 'ORD-5001',
            trackingNumber: 'TRK-6001',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'نیکروش',
            description: 'بررسی کیفیت اولیه',
            miCode: '1001',
            standardBomId: 'sb-1',
            approvalStatus: 'approved',
            reviewedBy: 'مصطفی',
            managementNote: 'وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد',
            editHistory: [
              {
                editedBy: 'نیکروش',
                editedAt: '2024-09-05T06:30:00.000Z',
                reason: 'خطای ترازو',
                heading:
                  'کاربر نیکروش در 1403/06/15 ساعت 10:00 به علت خطای ترازو تغییرات زیر را انجام داد',
                changes: ['وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد'],
              },
            ],
            score: 3.5,
            lines: [
              {
                componentId: 'c1',
                componentName: 'مغزی',
                materialId: 'm1',
                materialName: 'مسی',
                actualWeight: 3,
                standardWeight: 2,
                difference: 1,
              },
            ],
          },
        ],
      });

      expect(result).toEqual({
        items: [
          {
            id: 'bom-1',
            orderNumber: 'ORD-5001',
            trackingNumber: 'TRK-6001',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'نیکروش',
            description: 'بررسی کیفیت اولیه',
            miCode: '1001',
            standardBomId: 'sb-1',
            approvalStatus: 'approved',
            reviewedBy: 'مصطفی',
            managementNote: 'وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد',
            editHistory: [
              {
                editedBy: 'نیکروش',
                editedAt: '2024-09-05T06:30:00.000Z',
                reason: 'خطای ترازو',
                heading:
                  'کاربر نیکروش در 1403/06/15 ساعت 10:00 به علت خطای ترازو تغییرات زیر را انجام داد',
                changes: ['وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد'],
              },
            ],
            lines: [
              {
                componentId: 'c1',
                componentName: 'مغزی',
                materialId: 'm1',
                materialName: 'مسی',
                actualWeight: 3,
                standardWeight: 2,
                difference: 1,
              },
            ],
          },
        ],
      });
    });

    it('defaults missing fields: a pending BOM with no reviewer and no note, an empty composition', () => {
      let result: unknown;
      gateway.dailyBoms('p1').subscribe((value) => (result = value));

      httpMock
        .expectOne({ method: 'POST', url: '/api/boms/dashboard/p1/daily-boms' })
        .flush({ items: [{}] });

      expect(result).toEqual({
        items: [
          {
            id: '',
            orderNumber: '',
            trackingNumber: '',
            registeredAt: '',
            registeredBy: '',
            description: '',
            miCode: '',
            standardBomId: null,
            approvalStatus: 'pending',
            reviewedBy: null,
            managementNote: null,
            editHistory: [],
            lines: [],
          },
        ],
      });
    });

    it('keeps an unmeasured line unmeasured: no actual weight, no difference (issue #136)', () => {
      let result: { items: { lines: unknown[] }[] } | undefined;
      gateway.dailyBoms('p1').subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard/p1/daily-boms' }).flush({
        items: [{ lines: [{ actualWeight: null, standardWeight: 20, difference: null }] }],
      });

      expect(result?.items[0]?.lines[0]).toMatchObject({
        actualWeight: null,
        standardWeight: 20,
        difference: null,
      });
    });

    it('defaults a line missing its ids, names and weights', () => {
      let result: { items: { lines: unknown[] }[] } | undefined;
      gateway.dailyBoms('p1').subscribe((value) => (result = value));

      httpMock
        .expectOne({ method: 'POST', url: '/api/boms/dashboard/p1/daily-boms' })
        .flush({ items: [{ lines: [{}] }] });

      expect(result?.items[0]?.lines).toEqual([
        {
          componentId: '',
          componentName: '',
          materialId: '',
          materialName: '',
          actualWeight: 0,
          standardWeight: null,
          difference: 0,
        },
      ]);
    });

    it('reads a daily BOM with no standard BOM: unpinned, no standard weight, no difference', () => {
      let result: { items: { standardBomId: string | null; lines: unknown[] }[] } | undefined;
      gateway.dailyBoms('p1').subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/dashboard/p1/daily-boms' }).flush({
        items: [
          {
            standardBomId: null,
            score: null,
            lines: [{ actualWeight: 12, standardWeight: null, difference: null }],
          },
        ],
      });

      expect(result?.items[0]?.standardBomId).toBeNull();
      expect(result?.items[0]?.lines[0]).toMatchObject({
        actualWeight: 12,
        standardWeight: null,
        difference: null,
      });
    });
  });
});
