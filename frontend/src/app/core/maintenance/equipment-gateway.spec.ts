import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EquipmentGateway } from './equipment-gateway';

describe('EquipmentGateway', () => {
  let gateway: EquipmentGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    gateway = TestBed.inject(EquipmentGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists every piece of equipment with its active plan item count, retired ones included', () => {
    let equipment: unknown;
    gateway.list().subscribe((value) => (equipment = value));

    httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush([
      { id: '1', name: 'اکسترودر 1', retired: false, activePlanItemCount: 3 },
      { id: '2', name: 'اکسترودر 2', retired: true, activePlanItemCount: 0 },
    ]);

    expect(equipment).toEqual([
      { id: '1', name: 'اکسترودر 1', retired: false, activePlanItemCount: 3 },
      { id: '2', name: 'اکسترودر 2', retired: true, activePlanItemCount: 0 },
    ]);
  });

  it('reads fields the response leaves out as empty, never undefined', () => {
    let equipment: unknown;
    gateway.list().subscribe((value) => (equipment = value));

    httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush([{ id: '1' }]);

    expect(equipment).toEqual([{ id: '1', name: '', retired: false, activePlanItemCount: 0 }]);
  });

  it('reads one piece of equipment with its active plan items', () => {
    let detail: unknown;
    gateway.get('1').subscribe((value) => (detail = value));

    httpMock.expectOne({ method: 'GET', url: '/api/equipment/1' }).flush({
      id: '1',
      name: 'اکسترودر 1',
      retired: false,
      planItems: [
        {
          id: 'p1',
          activityId: 'a1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'electrical',
          intervalDays: 30,
          firstDueDate: '2026-09-23',
          nextDueDate: '2026-10-23',
        },
        { id: 'p2' },
      ],
    });

    expect(detail).toEqual({
      id: '1',
      name: 'اکسترودر 1',
      retired: false,
      planItems: [
        {
          id: 'p1',
          activityId: 'a1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'electrical',
          intervalDays: 30,
          firstDueDate: '2026-09-23',
          nextDueDate: '2026-10-23',
        },
        {
          id: 'p2',
          activityId: '',
          activityName: '',
          activitySpecialty: null,
          intervalDays: 0,
          firstDueDate: '',
          nextDueDate: '',
        },
      ],
      inactivePlanItems: [],
    });
  });

  it('reads one piece of equipment with its deactivated plan items, in the API’s order', () => {
    let detail: unknown;
    gateway.get('1').subscribe((value) => (detail = value));

    httpMock.expectOne({ method: 'GET', url: '/api/equipment/1' }).flush({
      id: '1',
      name: 'اکسترودر 1',
      retired: false,
      planItems: [],
      inactivePlanItems: [
        {
          id: 'p1',
          activityId: 'a1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'electrical',
          intervalDays: 30,
          firstDueDate: '2026-09-23',
          deactivatedAt: '2026-10-02T06:30:00.000Z',
        },
        { id: 'p2' },
      ],
    });

    expect(detail).toEqual({
      id: '1',
      name: 'اکسترودر 1',
      retired: false,
      planItems: [],
      inactivePlanItems: [
        {
          id: 'p1',
          activityId: 'a1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'electrical',
          intervalDays: 30,
          firstDueDate: '2026-09-23',
          deactivatedAt: '2026-10-02T06:30:00.000Z',
        },
        {
          id: 'p2',
          activityId: '',
          activityName: '',
          activitySpecialty: null,
          intervalDays: 0,
          firstDueDate: '',
          deactivatedAt: '',
        },
      ],
    });
  });

  it('registers equipment by name and answers its new id', () => {
    let id: string | undefined;
    gateway.register('اکسترودر 1').subscribe((created) => (id = created));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/equipment' });
    expect(request.request.body).toEqual({ name: 'اکسترودر 1' });
    request.flush({ id: '1' }, { status: 201, statusText: 'Created' });

    expect(id).toBe('1');
  });

  it('renames equipment', () => {
    let completed = false;
    gateway.rename('1', 'اکسترودر اصلی').subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/equipment/1' });
    expect(request.request.body).toEqual({ name: 'اکسترودر اصلی' });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  // Issue #110: the System Admin's correction is the same rename, flagged to reach the history too.
  it('renames equipment with the correction applied to every related record when asked', () => {
    let completed = false;
    gateway.rename('1', 'اکسترودر اصلی', true).subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/equipment/1' });
    expect(request.request.body).toEqual({ name: 'اکسترودر اصلی', applyToRelatedRecords: true });
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('deletes retired equipment', () => {
    let completed = false;
    gateway.delete('1').subscribe(() => (completed = true));

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/equipment/1' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('reactivates retired equipment, every row continuing its calendar', () => {
    let completed = false;
    gateway.reactivate('1', []).subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/equipment/1/reactivation' });
    expect(request.request.body).toEqual({});
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('reactivates retired equipment with a new first due date for the rows given one', () => {
    gateway.reactivate('1', [{ planItemId: 'p1', firstDueDate: '2026-11-10' }]).subscribe();

    const request = httpMock.expectOne({ method: 'POST', url: '/api/equipment/1/reactivation' });
    expect(request.request.body).toEqual({
      rescheduledItems: [{ planItemId: 'p1', firstDueDate: '2026-11-10' }],
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('retires equipment', () => {
    let completed = false;
    gateway.retire('1').subscribe(() => (completed = true));

    httpMock
      .expectOne({ method: 'POST', url: '/api/equipment/1/retirement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
  });

  it('reads the maintenance history, a missing note as an empty one and a missing delay, specialty or operating hours as none', () => {
    let history: unknown;
    gateway.maintenanceHistory('1').subscribe((value) => (history = value));

    httpMock
      .expectOne({ method: 'POST', url: '/api/equipment/1/maintenance-history/search' })
      .flush([
        {
          id: 'e2',
          planItemId: 'p1',
          activityName: 'تعویض روغن',
          dueDate: '2026-10-23',
          performedAt: '2026-10-25T07:00:00.000Z',
          performedBy: 'مسلمی',
          status: 'late',
          notes: null,
          daysLate: 2,
          activitySpecialty: 'mechanical',
          operatingHours: 1250.5,
        },
        {
          id: 'e1',
          activityName: 'تعویض روغن',
          dueDate: '2026-09-23',
          performedAt: '2026-09-23T07:00:00.000Z',
          performedBy: 'مسلمی',
          status: 'on_time',
          notes: 'فیلتر هم عوض شد',
        },
      ]);

    expect(history).toEqual([
      {
        kind: 'executed',
        id: 'e2',
        planItemId: 'p1',
        activityName: 'تعویض روغن',
        dueDate: '2026-10-23',
        performedAt: '2026-10-25T07:00:00.000Z',
        performedBy: 'مسلمی',
        status: 'late',
        notes: '',
        daysLate: 2,
        activitySpecialty: 'mechanical',
        operatingHours: 1250.5,
      },
      {
        kind: 'executed',
        id: 'e1',
        activityName: 'تعویض روغن',
        dueDate: '2026-09-23',
        performedAt: '2026-09-23T07:00:00.000Z',
        performedBy: 'مسلمی',
        status: 'on_time',
        planItemId: '',
        notes: 'فیلتر هم عوض شد',
        daysLate: null,
        activitySpecialty: null,
        operatingHours: null,
      },
    ]);
  });

  it('reads a missed occurrence as one, with no execution, performer or time (issue #114)', () => {
    let history: unknown;
    gateway.maintenanceHistory('1').subscribe((value) => (history = value));

    httpMock
      .expectOne({ method: 'POST', url: '/api/equipment/1/maintenance-history/search' })
      .flush([
        {
          kind: 'missed',
          id: null,
          planItemId: 'p1',
          activityName: 'تعویض روغن',
          activitySpecialty: 'mechanical',
          dueDate: '2026-09-23',
          performedAt: null,
          performedBy: null,
          status: 'missed',
          notes: null,
          daysLate: null,
          operatingHours: null,
        },
      ]);

    expect(history).toEqual([
      {
        kind: 'missed',
        planItemId: 'p1',
        activityName: 'تعویض روغن',
        activitySpecialty: 'mechanical',
        dueDate: '2026-09-23',
        status: 'missed',
      },
    ]);
  });

  const search = () =>
    httpMock.expectOne({ method: 'POST', url: '/api/equipment/1/maintenance-history/search' });

  it('asks the whole history when given no time', () => {
    gateway.maintenanceHistory('1').subscribe();

    const request = search();
    expect(request.request.body).toEqual({});
    request.flush([]);
  });

  it('asks the history of the chosen shifts, with nothing but their date and name (issue #209)', () => {
    const shifts = [
      { date: '1405/07/06', name: 'صبح' },
      { date: '1405/07/08', name: 'شب' },
    ];

    const picked = shifts.map((shift) => ({ ...shift, chosen: true }));

    gateway.maintenanceHistory('1', { shifts: picked }).subscribe();

    const request = search();
    expect(request.request.body).toEqual({ shifts });
    request.flush([]);
  });

  it('asks the history of a free range by its two instants', () => {
    const from = '2026-09-22T20:30:00.000Z';
    const to = '2026-09-23T20:29:59.999Z';

    gateway.maintenanceHistory('1', { from, to }).subscribe();

    const request = search();
    expect(request.request.body).toEqual({ from, to });
    request.flush([]);
  });
});
