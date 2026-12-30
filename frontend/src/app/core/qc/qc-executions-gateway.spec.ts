import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { QcExecutionsGateway } from './qc-executions-gateway';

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

    const request = httpMock.expectOne(
      (candidate) => candidate.method === 'GET' && candidate.url === '/api/qc-executions',
    );
    expect(request.request.params.keys()).toEqual([]);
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

    const request = httpMock.expectOne((candidate) => candidate.url === '/api/qc-executions');
    const params = request.request.params;
    expect(params.get('from')).toBe('2026-09-22T20:30:00.000Z');
    expect(params.get('to')).toBe('2026-09-23T20:29:59.999Z');
    expect(params.get('equipmentId')).toBe('e1');
    expect(params.has('activityId')).toBe(false);
    expect(params.get('performedById')).toBe('u1');
    expect(params.get('trackingNumber')).toBe('TR-10');
    request.flush({ executions: [], counts: [] });
  });

  it('leaves a whitespace-only tracking number off', () => {
    gateway.history({ trackingNumber: '   ' }).subscribe();

    const request = httpMock.expectOne((candidate) => candidate.url === '/api/qc-executions');
    expect(request.request.params.has('trackingNumber')).toBe(false);
    request.flush({ executions: [], counts: [] });
  });

  it('reads the dashboard for a preset period, sending only the period and the set filters', () => {
    gateway
      .dashboard({
        range: { period: '7d' },
        equipmentId: 'e1',
        activityId: '',
        performedById: '',
        trackingNumber: '  TR-1 ',
      })
      .subscribe();

    const request = httpMock.expectOne(
      (candidate) => candidate.method === 'GET' && candidate.url === '/api/qc-executions/dashboard',
    );
    const params = request.request.params;
    expect(params.keys().sort()).toEqual(['equipmentId', 'period', 'trackingNumber']);
    expect(params.get('period')).toBe('7d');
    expect(params.get('equipmentId')).toBe('e1');
    expect(params.get('trackingNumber')).toBe('TR-1');
    request.flush({ from: '', to: '', summary: {}, equipment: [], inspectors: [], visits: [] });
  });

  it('reads the dashboard for a custom range as from and to, with no period', () => {
    gateway
      .dashboard({
        range: { from: '2026-09-22T20:30:00.000Z', to: '2026-09-23T20:29:59.999Z' },
        equipmentId: '',
        activityId: 'q1',
        performedById: 'u1',
        trackingNumber: '',
      })
      .subscribe();

    const request = httpMock.expectOne(
      (candidate) => candidate.url === '/api/qc-executions/dashboard',
    );
    const params = request.request.params;
    expect(params.keys().sort()).toEqual(['activityId', 'from', 'performedById', 'to']);
    expect(params.get('from')).toBe('2026-09-22T20:30:00.000Z');
    expect(params.get('to')).toBe('2026-09-23T20:29:59.999Z');
    request.flush({ from: '', to: '', summary: {}, equipment: [], inspectors: [], visits: [] });
  });

  it('maps the dashboard in full, a missing field given its empty value', () => {
    let dashboard: unknown;
    gateway
      .dashboard({
        range: { period: '24h' },
        equipmentId: '',
        activityId: '',
        performedById: '',
        trackingNumber: '',
      })
      .subscribe((value) => (dashboard = value));

    httpMock
      .expectOne((candidate) => candidate.url === '/api/qc-executions/dashboard')
      .flush({
        from: '2026-09-22T16:30:00.000Z',
        to: '2026-09-23T16:30:00.000Z',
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
