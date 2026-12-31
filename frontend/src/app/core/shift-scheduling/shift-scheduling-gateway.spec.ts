import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ShiftProgramDetails, ShiftSchedulingGateway } from './shift-scheduling-gateway';

const MORNING = { name: 'صبح', from: '06:00', to: '18:00' };
const DETAILS: ShiftProgramDetails = {
  name: 'برنامه هفتگی',
  kind: 'repeating',
  startsAt: '2027-01-02T02:30:00.000Z',
  cycleDays: 2,
  days: [{ shifts: [MORNING] }, { shifts: [] }],
};

describe('ShiftSchedulingGateway', () => {
  let gateway: ShiftSchedulingGateway;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(ShiftSchedulingGateway);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists the programs with their status and the shifts of each cycle day', () => {
    let programs: unknown;
    gateway.programs().subscribe((value) => (programs = value));

    const program = { id: 'p1', status: 'running', ...DETAILS };
    httpMock.expectOne({ method: 'GET', url: '/api/shift-programs' }).flush([program]);

    expect(programs).toEqual([program]);
  });

  it('defines a program', () => {
    let completed = false;
    gateway.define(DETAILS).subscribe(() => (completed = true));

    const request = httpMock.expectOne({ method: 'POST', url: '/api/shift-programs' });
    expect(request.request.body).toEqual(DETAILS);
    request.flush({ id: 'p1' }, { status: 201, statusText: 'Created' });

    expect(completed).toBe(true);
  });

  it('edits a program as a whole', () => {
    gateway.edit('p1', DETAILS).subscribe();

    const request = httpMock.expectOne({ method: 'PUT', url: '/api/shift-programs/p1' });
    expect(request.request.body).toEqual(DETAILS);
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('cancels a program', () => {
    gateway.cancel('p1').subscribe();

    httpMock
      .expectOne({ method: 'DELETE', url: '/api/shift-programs/p1' })
      .flush(null, { status: 204, statusText: 'No Content' });
  });

  it('reads the shift days between two dates, with a day no program covers any more', () => {
    let days: unknown;
    gateway.days({ from: '2027-01-02', to: '2027-01-08' }).subscribe((value) => (days = value));

    const day = {
      date: '1405/10/12',
      startsAt: '2027-01-02T02:30:00.000Z',
      endsAt: '2027-01-03T02:30:00.000Z',
      programName: null,
      corrected: true,
      segments: [
        {
          ...MORNING,
          startsAt: '2027-01-02T02:30:00.000Z',
          endsAt: '2027-01-02T14:30:00.000Z',
          closedGap: false,
        },
      ],
    };
    httpMock
      .expectOne({ method: 'GET', url: '/api/shift-calendar/days?from=2027-01-02&to=2027-01-08' })
      .flush([day]);

    expect(days).toEqual([day]);
  });

  it('reads the days as if one program did not exist', () => {
    gateway.days({ from: '2027-01-02', to: '2027-01-08', withoutProgramId: 'p1' }).subscribe();

    httpMock
      .expectOne({
        method: 'GET',
        url: '/api/shift-calendar/days?from=2027-01-02&to=2027-01-08&withoutProgramId=p1',
      })
      .flush([]);
  });

  it('reads the current shift, and that there is none', () => {
    const answers: unknown[] = [];
    const current = {
      date: '1405/10/12',
      ...MORNING,
      startsAt: '2027-01-02T02:30:00.000Z',
      endsAt: '2027-01-02T14:30:00.000Z',
    };

    gateway.currentShift().subscribe((value) => answers.push(value));
    httpMock.expectOne({ method: 'GET', url: '/api/shift-calendar/current' }).flush(current);
    gateway.currentShift().subscribe((value) => answers.push(value));
    httpMock.expectOne({ method: 'GET', url: '/api/shift-calendar/current' }).flush(null);

    expect(answers).toEqual([current, null]);
  });

  it('reads the shifts a preset means', () => {
    let shifts: unknown;
    gateway.recentShifts('previous-week').subscribe((value) => (shifts = value));

    const answer = [
      { date: '1405/10/16', name: 'صبح' },
      { date: '1405/10/16', name: 'شب' },
    ];
    httpMock
      .expectOne({ method: 'GET', url: '/api/shift-calendar/recent-shifts?preset=previous-week' })
      .flush(answer);

    expect(shifts).toEqual(answer);
  });

  // 22:30 UTC is already the next day in Tehran: the date in the path is Tehran's.
  it('corrects the day that starts at an instant, under its Tehran date', () => {
    gateway.correctDay('2027-01-05T22:30:00.000Z', [MORNING]).subscribe();

    const request = httpMock.expectOne({
      method: 'PUT',
      url: '/api/shift-calendar/days/2027-01-06',
    });
    expect(request.request.body).toEqual({
      shifts: [MORNING],
      startsAt: '2027-01-05T22:30:00.000Z',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});
