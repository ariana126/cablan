import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuditLogGateway } from './audit-log-gateway';

const NIGHT_1 = { date: '1405/04/01', name: 'شب' };
const NIGHT_3 = { date: '1405/04/03', name: 'شب' };

describe('AuditLogGateway', () => {
  let gateway: AuditLogGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(AuditLogGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('list', () => {
    it('requests a page with no filter field at all when none are given', () => {
      gateway.list(1, 20).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/audit-log' });
      expect(request.request.body).toEqual({ page: 1, pageSize: 20 });

      request.flush({ items: [], total: 0 });
    });

    it('omits a filter field entirely when it is left undefined', () => {
      gateway.list(1, 20, { actors: undefined, recordId: 'r-1' }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/audit-log' });
      expect(request.request.body).toEqual({ page: 1, pageSize: 20, filters: { recordId: 'r-1' } });
      expect(Object.prototype.hasOwnProperty.call(request.request.body.filters, 'actors')).toBe(
        false,
      );

      request.flush({ items: [], total: 0 });
    });

    it('forwards an empty list as-is, since it means "match nothing"', () => {
      gateway.list(1, 20, { actions: [], shifts: [] }).subscribe();

      const request = httpMock.expectOne({ method: 'POST', url: '/api/audit-log' });
      expect(request.request.body).toEqual({
        page: 1,
        pageSize: 20,
        filters: { actions: [], shifts: [] },
      });

      request.flush({ items: [], total: 0 });
    });

    it('nests every filter field under filters and maps the response page of entries', () => {
      let page: unknown;
      gateway
        .list(2, 10, {
          actors: ['مصطفی'],
          recordTypes: ['Bom', 'StandardBom'],
          actions: ['Edited'],
          recordId: '66666666-6666-6666-6666-666666666666',
          from: '2026-06-21T00:00:00.000Z',
          to: '2026-06-26T00:00:00.000Z',
          shifts: [NIGHT_1, NIGHT_3],
        })
        .subscribe((value) => (page = value));

      const request = httpMock.expectOne({ method: 'POST', url: '/api/audit-log' });
      expect(request.request.body).toEqual({
        page: 2,
        pageSize: 10,
        filters: {
          actors: ['مصطفی'],
          recordTypes: ['Bom', 'StandardBom'],
          actions: ['Edited'],
          recordId: '66666666-6666-6666-6666-666666666666',
          from: '2026-06-21T00:00:00.000Z',
          to: '2026-06-26T00:00:00.000Z',
          shifts: [NIGHT_1, NIGHT_3],
        },
      });

      request.flush({
        items: [
          {
            id: '1',
            occurredAt: '2026-06-22T09:45:00.000Z',
            actorName: 'مصطفی',
            recordType: 'StandardBom',
            recordId: '66666666-6666-6666-6666-666666666666',
            action: 'Edited',
            shift: { date: '1405/04/01', name: 'صبح' },
          },
        ],
        total: 7,
      });

      expect(page).toEqual({
        items: [
          {
            id: '1',
            occurredAt: '2026-06-22T09:45:00.000Z',
            actorName: 'مصطفی',
            recordType: 'StandardBom',
            recordId: '66666666-6666-6666-6666-666666666666',
            action: 'Edited',
            shift: { date: '1405/04/01', name: 'صبح' },
          },
        ],
        total: 7,
      });
    });

    it('defaults missing fields on an entry and a missing total', () => {
      let page: unknown;
      gateway.list(1, 20).subscribe((value) => (page = value));

      httpMock.expectOne({ method: 'POST', url: '/api/audit-log' }).flush({ items: [{}] });

      expect(page).toEqual({
        items: [
          {
            id: '',
            occurredAt: '',
            actorName: '',
            recordType: 'User',
            recordId: '',
            action: 'Registered',
            shift: null,
          },
        ],
        total: 0,
      });
    });
  });

  describe('filterOptions', () => {
    it('maps the distinct filterable values', () => {
      let options: unknown;
      gateway.filterOptions().subscribe((value) => (options = value));

      httpMock
        .expectOne({ method: 'GET', url: '/api/audit-log/filter-options' })
        .flush({ actors: ['مصطفی'], recordTypes: ['Bom'], actions: ['Registered', 'Edited'] });

      expect(options).toEqual({
        actors: ['مصطفی'],
        recordTypes: ['Bom'],
        actions: ['Registered', 'Edited'],
      });
    });

    it('defaults missing lists to empty', () => {
      let options: unknown;
      gateway.filterOptions().subscribe((value) => (options = value));

      httpMock.expectOne({ method: 'GET', url: '/api/audit-log/filter-options' }).flush({});

      expect(options).toEqual({ actors: [], recordTypes: [], actions: [] });
    });
  });

  describe('changes', () => {
    it("fetches a single entry's field-level changes", () => {
      let result: unknown;
      gateway.changes('1').subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'GET', url: '/api/audit-log/1/changes' }).flush({
        changes: [
          { field: 'standardLength', previousValue: '305', newValue: '310' },
          { field: 'brand', previousValue: 'Legrand', newValue: 'Nexans' },
        ],
        subject: null,
      });

      expect(result).toEqual({
        changes: [
          { field: 'standardLength', previousValue: '305', newValue: '310' },
          { field: 'brand', previousValue: 'Legrand', newValue: 'Nexans' },
        ],
        subject: null,
      });
    });

    it('maps the subject the entry is identified by (a daily BOM approval)', () => {
      let result: unknown;
      gateway.changes('1').subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'GET', url: '/api/audit-log/1/changes' }).flush({
        changes: [{ field: 'approvalStatus', previousValue: 'unapproved', newValue: 'approved' }],
        subject: { field: 'trackingNumber', value: 'TRK-3005' },
      });

      expect(result).toEqual({
        changes: [{ field: 'approvalStatus', previousValue: 'unapproved', newValue: 'approved' }],
        subject: { field: 'trackingNumber', value: 'TRK-3005' },
      });
    });

    it('returns no changes and no subject when the response carries neither', () => {
      let result: unknown;
      gateway.changes('1').subscribe((value) => (result = value));

      httpMock.expectOne({ method: 'GET', url: '/api/audit-log/1/changes' }).flush({});

      expect(result).toEqual({ changes: [], subject: null });
    });

    it('defaults missing fields on a change entry and on the subject', () => {
      let result: unknown;
      gateway.changes('1').subscribe((value) => (result = value));

      httpMock
        .expectOne({ method: 'GET', url: '/api/audit-log/1/changes' })
        .flush({ changes: [{}], subject: {} });

      expect(result).toEqual({
        changes: [{ field: '', previousValue: '', newValue: '' }],
        subject: { field: '', value: '' },
      });
    });
  });
});
