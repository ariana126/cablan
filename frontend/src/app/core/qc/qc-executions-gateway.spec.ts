import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  AppQcDashboard,
  AppQcDashboardQuery,
  AppQcDashboardRange,
  QcExecutionsGateway,
} from './qc-executions-gateway';

const SHIFTS = [
  { date: '1405/07/01', name: 'صبح' },
  { date: '1405/07/01', name: 'شب' },
];

const NO_FILTER: AppQcDashboardQuery = {
  range: undefined,
  equipmentId: '',
  activityId: '',
  performedById: '',
  trackingNumber: '',
};

describe('QcExecutionsGateway', () => {
  let gateway: QcExecutionsGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(QcExecutionsGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads every record with no filter at all, and maps records and counts in full', () => {
    let history: unknown;
    gateway.history({}).subscribe((value) => (history = value));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/qc-executions/search' });
    expect(request.request.body).toEqual({});
    request.flush({
      executions: [
        {
          id: 'x2',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-24T08:50:00.000Z',
          trackingNumber: 'TR-101',
          result: 'issue',
          notes: null,
          previousPerformedAt: '2026-09-23T05:30:00.000Z',
          intervalMinutes: 1640,
        },
        { id: 'x1' },
      ],
      counts: [
        {
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          count: 2,
        },
      ],
    });

    expect(history).toEqual({
      executions: [
        {
          id: 'x2',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-24T08:50:00.000Z',
          trackingNumber: 'TR-101',
          result: 'issue',
          notes: null,
          previousPerformedAt: '2026-09-23T05:30:00.000Z',
          intervalMinutes: 1640,
        },
        {
          id: 'x1',
          equipmentId: '',
          equipmentName: '',
          activityId: '',
          activityName: '',
          performedById: '',
          performedByName: '',
          performedAt: '',
          trackingNumber: '',
          result: 'ok',
          notes: null,
          previousPerformedAt: null,
          intervalMinutes: null,
        },
      ],
      counts: [
        {
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          count: 2,
        },
      ],
    });
  });

  it('sends each filter that is set, the tracking number trimmed, and leaves blank ones off', () => {
    gateway
      .history({
        from: '2026-09-22T20:30:00.000Z',
        to: '2026-09-23T20:29:59.999Z',
        equipmentId: 'e1',
        activityId: '',
        performedById: 'u1',
        trackingNumber: '  TR-10 ',
      })
      .subscribe();

    const request = httpMock.expectOne('/api/qc-executions/search');
    expect(request.request.body).toEqual({
      from: '2026-09-22T20:30:00.000Z',
      to: '2026-09-23T20:29:59.999Z',
      equipmentId: 'e1',
      performedById: 'u1',
      trackingNumber: 'TR-10',
    });
    request.flush({ executions: [], counts: [] });
  });

  it('leaves a whitespace-only tracking number off', () => {
    gateway.history({ trackingNumber: '   ' }).subscribe();

    const request = httpMock.expectOne('/api/qc-executions/search');
    expect(request.request.body).toEqual({});
    request.flush({ executions: [], counts: [] });
  });

  it.each([[SHIFTS], [[]]])('sends the chosen shifts, even none of them: %j', (shifts) => {
    gateway.history({ shifts, equipmentId: 'e1' }).subscribe();

    const request = httpMock.expectOne('/api/qc-executions/search');
    expect(request.request.body).toEqual({ shifts, equipmentId: 'e1' });
    request.flush({ executions: [], counts: [] });
  });

  it.each<[string, AppQcDashboardRange | undefined, object]>([
    ['no time, which the server then picks', undefined, {}],
    ['a preset', { preset: 'previous-day' }, { preset: 'previous-day' }],
    ['shifts', { shifts: SHIFTS }, { shifts: SHIFTS }],
    [
      'a free range',
      { from: '2026-09-22T20:30:00.000Z', to: '2026-09-23T20:29:59.999Z' },
      { from: '2026-09-22T20:30:00.000Z', to: '2026-09-23T20:29:59.999Z' },
    ],
  ])('reads the dashboard for %s, with the set filters alone', (_what, range, body) => {
    gateway
      .dashboard({ ...NO_FILTER, range, equipmentId: 'e1', trackingNumber: '  TR-1 ' })
      .subscribe();

    const request = httpMock.expectOne({ method: 'POST', url: '/api/qc-executions/dashboard' });
    expect(request.request.body).toEqual({ ...body, equipmentId: 'e1', trackingNumber: 'TR-1' });
    request.flush({});
  });

  it('maps the last 24 hours, which are no shifts', () => {
    let dashboard: AppQcDashboard | undefined;
    gateway.dashboard(NO_FILTER).subscribe((value) => (dashboard = value));

    httpMock
      .expectOne('/api/qc-executions/dashboard')
      .flush({ preset: null, shifts: null, separateShifts: false, endsNow: true });

    expect(dashboard).toMatchObject({
      preset: null,
      shifts: null,
      separateShifts: false,
      endsNow: true,
    });
  });

  it('maps the dashboard in full, a missing field given its empty value', () => {
    let dashboard: unknown;
    gateway.dashboard(NO_FILTER).subscribe((value) => (dashboard = value));

    httpMock.expectOne('/api/qc-executions/dashboard').flush({
      from: '2026-09-22T16:30:00.000Z',
      to: '2026-09-23T16:30:00.000Z',
      preset: 'previous-day',
      shifts: SHIFTS,
      separateShifts: true,
      endsNow: false,
      summary: {
        equipmentWithVisitsCount: 1,
        visitCount: 2,
        activityCount: 3,
        inspectorCount: 1,
      },
      equipment: [
        {
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          retired: false,
          visitCount: 2,
          activityCount: 3,
          lastVisitAt: '2026-09-23T10:00:00.000Z',
          lastInspectorName: 'نیکروش',
          minutesSinceLastVisit: 390,
          averageIntervalMinutes: 120,
          maxIntervalMinutes: 120,
          activities: [
            {
              activityId: 'q1',
              activityName: 'بازرسی ابعادی',
              count: 2,
              lastPerformedAt: '2026-09-23T10:00:00.000Z',
              averageIntervalMinutes: 120,
              maxIntervalMinutes: 120,
            },
          ],
        },
        { equipmentId: 'e2' },
      ],
      inspectors: [
        {
          performedById: 'u1',
          performedByName: 'نیکروش',
          equipmentCount: 1,
          visitCount: 2,
          activityCount: 3,
          firstVisitAt: '2026-09-23T08:00:00.000Z',
          lastVisitAt: '2026-09-23T10:00:00.000Z',
        },
      ],
      visits: [
        {
          visitId: 's2',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-23T10:00:00.000Z',
          trackingNumber: 'TR-2',
          minutesSincePreviousVisit: 120,
          minutesSinceInspectorsPreviousVisit: 45,
          executions: [
            { executionId: 'x3', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: null },
            { executionId: 'x4' },
          ],
        },
      ],
      issues: [
        {
          executionId: 'x3',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-23T10:00:00.000Z',
          trackingNumber: 'TR-2',
          notes: 'خراش روی روکش',
        },
        { executionId: 'x4' },
      ],
    });

    expect(dashboard).toEqual({
      from: '2026-09-22T16:30:00.000Z',
      to: '2026-09-23T16:30:00.000Z',
      preset: 'previous-day',
      shifts: SHIFTS,
      separateShifts: true,
      endsNow: false,
      summary: { equipmentWithVisitsCount: 1, visitCount: 2, activityCount: 3, inspectorCount: 1 },
      equipment: [
        {
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          retired: false,
          visitCount: 2,
          activityCount: 3,
          lastVisitAt: '2026-09-23T10:00:00.000Z',
          lastInspectorName: 'نیکروش',
          minutesSinceLastVisit: 390,
          averageIntervalMinutes: 120,
          maxIntervalMinutes: 120,
          activities: [
            {
              activityId: 'q1',
              activityName: 'بازرسی ابعادی',
              count: 2,
              lastPerformedAt: '2026-09-23T10:00:00.000Z',
              averageIntervalMinutes: 120,
              maxIntervalMinutes: 120,
            },
          ],
        },
        {
          equipmentId: 'e2',
          equipmentName: '',
          retired: false,
          visitCount: 0,
          activityCount: 0,
          lastVisitAt: null,
          lastInspectorName: null,
          minutesSinceLastVisit: null,
          averageIntervalMinutes: null,
          maxIntervalMinutes: null,
          activities: [],
        },
      ],
      inspectors: [
        {
          performedById: 'u1',
          performedByName: 'نیکروش',
          equipmentCount: 1,
          visitCount: 2,
          activityCount: 3,
          firstVisitAt: '2026-09-23T08:00:00.000Z',
          lastVisitAt: '2026-09-23T10:00:00.000Z',
        },
      ],
      visits: [
        {
          visitId: 's2',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-23T10:00:00.000Z',
          trackingNumber: 'TR-2',
          minutesSincePreviousVisit: 120,
          minutesSinceInspectorsPreviousVisit: 45,
          executions: [
            { executionId: 'x3', activityId: 'q1', activityName: 'بازرسی ابعادی', notes: null },
            { executionId: 'x4', activityId: '', activityName: '', notes: null },
          ],
        },
      ],
      issues: [
        {
          executionId: 'x3',
          equipmentId: 'e1',
          equipmentName: 'اکسترودر 1',
          activityId: 'q1',
          activityName: 'بازرسی ابعادی',
          performedById: 'u1',
          performedByName: 'نیکروش',
          performedAt: '2026-09-23T10:00:00.000Z',
          trackingNumber: 'TR-2',
          notes: 'خراش روی روکش',
        },
        {
          executionId: 'x4',
          equipmentId: '',
          equipmentName: '',
          activityId: '',
          activityName: '',
          performedById: '',
          performedByName: '',
          performedAt: '',
          trackingNumber: '',
          notes: '',
        },
      ],
    });
  });

  it('reads the filter options', () => {
    let options: unknown;
    gateway.filterOptions().subscribe((value) => (options = value));

    httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush({
      equipment: [{ id: 'e1', name: 'اکسترودر 1', retired: true }],
      activities: [{ id: 'q1', name: 'بازرسی ابعادی' }],
    });

    expect(options).toEqual({
      equipment: [{ id: 'e1', name: 'اکسترودر 1', retired: true }],
      activities: [{ id: 'q1', name: 'بازرسی ابعادی' }],
      performers: [],
    });
  });

  it('deletes a record', () => {
    let completed = false;
    gateway.delete('x1').subscribe({ complete: () => (completed = true) });

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/qc-executions/x1' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });
});
