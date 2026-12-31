import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BomReportGateway } from './bom-report-gateway';

describe('BomReportGateway', () => {
  let gateway: BomReportGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(BomReportGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('report', () => {
    it('requests a page with no filters key at all when none are given', () => {
      gateway.report(1, 20).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body).toEqual({ page: 1, pageSize: 20 });
      expect(Object.prototype.hasOwnProperty.call(request.request.body, 'filters')).toBe(false);

      request.flush({ items: [], total: 0 });
    });

    it('omits a field from filters entirely when it is left undefined — "no filter"', () => {
      gateway.report(1, 20, { orderNumbers: undefined, productNames: ['کابل'] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(
        Object.prototype.hasOwnProperty.call(request.request.body.filters, 'orderNumbers'),
      ).toBe(false);
      expect(request.request.body.filters).toEqual({ productNames: ['کابل'] });

      request.flush({ items: [], total: 0 });
    });

    it('sends an explicit empty array for a field with every value deselected — "match nothing"', () => {
      gateway.report(1, 20, { orderNumbers: [] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body.filters).toEqual({ orderNumbers: [] });

      request.flush({ items: [], total: 0 });
    });

    it('sends the registered-at range and maps the response page of rows', () => {
      let page: unknown;
      gateway
        .report(2, 10, {
          registeredAtFrom: '2026-06-21T00:00:00.000Z',
          registeredAtTo: '2026-06-26T00:00:00.000Z',
        })
        .subscribe((value) => (page = value));

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body).toEqual({
        page: 2,
        pageSize: 10,
        filters: {
          registeredAtFrom: '2026-06-21T00:00:00.000Z',
          registeredAtTo: '2026-06-26T00:00:00.000Z',
        },
      });

      request.flush({
        items: [
          {
            id: '1',
            orderNumber: 'ORD-2001',
            trackingNumber: 'TRK-3001',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'نیکروش',
            miCode: '1001',
            productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
            productCode: '02/003/7',
            approvalStatus: 'rejected',
            reviewedBy: 'مصطفی',
            sampleLength: 25,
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
            resamplable: true,
          },
        ],
        total: 4,
      });

      expect(page).toEqual({
        items: [
          {
            id: '1',
            orderNumber: 'ORD-2001',
            trackingNumber: 'TRK-3001',
            registeredAt: '2026-06-22T04:00:00.000Z',
            registeredBy: 'نیکروش',
            miCode: '1001',
            productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
            productCode: '02/003/7',
            approvalStatus: 'rejected',
            reviewedBy: 'مصطفی',
            sampleLength: 25,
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
            resamplable: true,
          },
        ],
        total: 4,
      });
    });

    it('defaults missing fields on a row and a missing total', () => {
      let page: unknown;
      gateway.report(1, 20).subscribe((value) => (page = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/report' }).flush({ items: [{}] });

      expect(page).toEqual({
        items: [
          {
            id: '',
            orderNumber: '',
            trackingNumber: '',
            registeredAt: '',
            registeredBy: '',
            miCode: '',
            productName: '',
            productCode: null,
            approvalStatus: 'pending',
            reviewedBy: null,
            sampleLength: null,
            editHistory: [],
            resamplable: false,
          },
        ],
        total: 0,
      });
    });
  });

  describe('approval filters', () => {
    it('sends the approval-status and reviewer filters as given, in the report request', () => {
      gateway.report(1, 20, { approvalStatuses: ['approved'], reviewers: ['مصطفی'] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body.filters).toEqual({
        approvalStatuses: ['approved'],
        reviewers: ['مصطفی'],
      });

      request.flush({ items: [], total: 0 });
    });

    it('sends them in the export request too', () => {
      gateway.export('perBom', { approvalStatuses: ['pending'], reviewers: [] }, 'UTC').subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(request.request.body.filters).toEqual({
        approvalStatuses: ['pending'],
        reviewers: [],
      });

      request.flush(new Blob());
    });
  });

  describe('the shift filter', () => {
    const shifts = [
      { date: '1403/04/01', name: 'صبح' },
      { date: '1403/05/01', name: 'صبح' },
    ];

    it.each([
      ['its shifts', shifts],
      ['an empty list, which matches nothing', []],
    ])('sends %s in the report and the export alike', (_what, chosen) => {
      gateway.report(1, 20, { shifts: chosen }).subscribe();
      const report = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(report.request.body.filters).toEqual({ shifts: chosen });
      report.flush({ items: [], total: 0 });

      gateway.export('perBom', { shifts: chosen }, 'UTC').subscribe();
      const exported = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(exported.request.body.filters).toEqual({ shifts: chosen });
      exported.flush(new Blob());
    });

    it('is left out while it is unset', () => {
      gateway.report(1, 20, { shifts: undefined }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body.filters).not.toHaveProperty('shifts');
      request.flush({ items: [], total: 0 });
    });
  });

  describe('order- and tracking-number filters', () => {
    it('sends the order-number and tracking-number filters as given, in the report request', () => {
      gateway.report(1, 20, { orderNumbers: ['ORD-2001'], trackingNumbers: [] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body.filters).toEqual({
        orderNumbers: ['ORD-2001'],
        trackingNumbers: [],
      });

      request.flush({ items: [], total: 0 });
    });

    it('sends them in the export request too', () => {
      gateway
        .export('perBom', { orderNumbers: [], trackingNumbers: ['TRK-3002'] }, 'UTC')
        .subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(request.request.body.filters).toEqual({
        orderNumbers: [],
        trackingNumbers: ['TRK-3002'],
      });

      request.flush(new Blob());
    });

    it('leaves both out of the request while they are unset', () => {
      gateway.report(1, 20, { productNames: ['کابل'] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
      expect(request.request.body.filters).toEqual({ productNames: ['کابل'] });

      request.flush({ items: [], total: 0 });
    });
  });

  describe('export', () => {
    const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const xlsx = new Blob(['xlsx'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    it('asks the API for the workbook in the chosen format, in the browser’s time zone, using only the filters', () => {
      gateway.export('perBom', { miCodes: ['1002'] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(request.request.body).toEqual({
        format: 'perBom',
        timeZone: browserTimeZone,
        filters: { miCodes: ['1002'] },
      });
      expect(request.request.responseType).toBe('blob');

      request.flush(xlsx);
    });

    it('sends an empty filters object as-is, rather than omitting the key, when nothing is set', () => {
      gateway.export('perMaterial', {}).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(request.request.body).toEqual({
        format: 'perMaterial',
        timeZone: browserTimeZone,
        filters: {},
      });

      request.flush(xlsx);
    });

    it('hands back the workbook under the file name the API gave it', () => {
      let file: unknown;
      gateway.export('perMaterial', {}).subscribe((value) => (file = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' }).flush(xlsx, {
        headers: {
          'Content-Disposition': "attachment; filename*=UTF-8''%DA%AF%D8%B2%D8%A7%D8%B1%D8%B4.xlsx",
        },
      });

      expect(file).toEqual({ blob: xlsx, fileName: 'گزارش.xlsx' });
    });

    it('falls back to the known file name when the API names none', () => {
      let file: unknown;
      gateway.export('perMaterial', {}).subscribe((value) => (file = value));

      httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' }).flush(xlsx);

      expect(file).toEqual({ blob: xlsx, fileName: 'گزارش-آنالیز-های-روزانه.xlsx' });
    });
  });

  describe('filterOptions', () => {
    it('fetches every distinct filterable value', () => {
      let options: unknown;
      gateway.filterOptions().subscribe((value) => (options = value));

      httpMock.expectOne({ method: 'GET', url: '/api/boms/report/filter-options' }).flush({
        orderNumbers: ['ORD-2001', 'ORD-2002'],
        trackingNumbers: ['TRK-3001', 'TRK-3002'],
        componentNames: ['مغزی', 'روکش'],
        miCodes: ['1001', '1002'],
        productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
        registeredByUsers: ['نیکروش', 'مصطفی'],
        approvalStatuses: ['approved', 'pending'],
        reviewers: ['مصطفی'],
      });

      expect(options).toEqual({
        orderNumbers: ['ORD-2001', 'ORD-2002'],
        trackingNumbers: ['TRK-3001', 'TRK-3002'],
        componentNames: ['مغزی', 'روکش'],
        miCodes: ['1001', '1002'],
        productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
        registeredByUsers: ['نیکروش', 'مصطفی'],
        approvalStatuses: ['approved', 'pending'],
        reviewers: ['مصطفی'],
      });
    });

    it('defaults every field to an empty array when the response carries none', () => {
      let options: unknown;
      gateway.filterOptions().subscribe((value) => (options = value));

      httpMock.expectOne({ method: 'GET', url: '/api/boms/report/filter-options' }).flush({});

      expect(options).toEqual({
        orderNumbers: [],
        trackingNumbers: [],
        componentNames: [],
        miCodes: [],
        productNames: [],
        registeredByUsers: [],
        approvalStatuses: [],
        reviewers: [],
      });
    });
  });

  describe('get', () => {
    it("fetches a single daily BOM's full detail, composition and total weight included", () => {
      let detail: unknown;
      gateway.get('1').subscribe((value) => (detail = value));

      httpMock.expectOne({ method: 'GET', url: '/api/boms/1' }).flush({
        id: '1',
        standardBomId: 'standard-bom-1',
        miCode: '1001',
        productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
        standardLength: 305,
        sampleLength: 25,
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredBy: 'نیکروش',
        registeredAt: '2026-06-22T04:00:00.000Z',
        description: 'بررسی کیفیت اولیه',
        components: [
          {
            id: 'c1',
            name: 'مغزی',
            materials: [
              { id: 'm1', name: 'مسی', weight: 10 },
              { id: 'm2', name: 'آلومینیوم', weight: 5 },
            ],
          },
        ],
        totalWeight: 15,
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
        resamplable: true,
      });

      expect(detail).toEqual({
        id: '1',
        standardBomId: 'standard-bom-1',
        miCode: '1001',
        productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
        standardLength: 305,
        sampleLength: 25,
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredBy: 'نیکروش',
        registeredAt: '2026-06-22T04:00:00.000Z',
        description: 'بررسی کیفیت اولیه',
        components: [
          {
            id: 'c1',
            name: 'مغزی',
            materials: [
              { id: 'm1', name: 'مسی', weight: 10 },
              { id: 'm2', name: 'آلومینیوم', weight: 5 },
            ],
          },
        ],
        totalWeight: 15,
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
        resamplable: true,
      });
    });

    it('keeps an unmeasured material unmeasured (issue #136)', () => {
      let detail: { components: { materials: { weight: number | null }[] }[] } | undefined;
      gateway.get('1').subscribe((value) => (detail = value));

      httpMock
        .expectOne({ method: 'GET', url: '/api/boms/1' })
        .flush({ components: [{ id: 'c', name: 'مغزی', materials: [{ id: 'm', weight: null }] }] });

      expect(detail?.components[0].materials[0].weight).toBeNull();
    });

    it('defaults missing fields, including an empty composition', () => {
      let detail: unknown;
      gateway.get('1').subscribe((value) => (detail = value));

      httpMock.expectOne({ method: 'GET', url: '/api/boms/1' }).flush({});

      expect(detail).toEqual({
        id: '',
        // MI design: none — «بدون آنالیز استاندارد».
        standardBomId: null,
        miCode: '',
        productName: '',
        standardLength: 0,
        sampleLength: null,
        orderNumber: '',
        trackingNumber: '',
        registeredBy: '',
        registeredAt: '',
        description: '',
        components: [],
        totalWeight: 0,
        approvalStatus: 'pending',
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        resamplable: false,
      });
    });
  });
});
