import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { PROBLEM } from '../../core/http/problem-details';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { QcEquipmentFolderPage } from './qc-equipment-folder-page';

const FOLDER = {
  id: 'e1',
  name: 'اکسترودر 1',
  retired: false,
  activities: [{ activityId: 'q1', activityName: 'بازرسی ابعادی', lastPerformedAt: null }],
};

const isHistory = (request: { url: string }) => request.url === '/api/qc-executions';

const RECORDS = 'سوابق انجام فعالیت‌ها';
const ASSIGNED = 'فعالیت‌های QC تجهیز';

const squeeze = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';

const tabs = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]'));

const selectedTab = (root: HTMLElement) =>
  squeeze(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent);

const sectionHeadings = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('section h2')).map((title) => squeeze(title.textContent));

/** The folder opens on its records (issue #157); the assigned activities are a tab away. */
async function openTab(fixture: ComponentFixture<unknown>, name: string) {
  const root = fixture.nativeElement as HTMLElement;
  tabs(root)
    .find((tab) => squeeze(tab.textContent) === name)!
    .click();
  await fixture.whenStable();
}

async function open(answer: { body: object; status?: number }, role = Role.management) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  await signInAs(role, httpMock);
  const fixture = TestBed.createComponent(QcEquipmentFolderPage);
  fixture.componentRef.setInput('equipmentId', 'e1');
  TestBed.inject(ApplicationRef).tick();
  httpMock
    .expectOne({ method: 'GET', url: '/api/qc-equipment/e1' })
    .flush(answer.body, { status: answer.status ?? 200, statusText: 'Answer' });
  // The records section asks for its own data next; stability waits until a test flushes it.
  TestBed.inject(ApplicationRef).tick();
  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
}

function flushHistory(httpMock: HttpTestingController) {
  TestBed.inject(ApplicationRef).tick();
  httpMock
    .expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' })
    .flush({ equipment: [], activities: [], performers: [] });
  const history = httpMock.expectOne(isHistory);
  expect(history.request.params.get('equipmentId')).toBe('e1');
  history.flush({ executions: [], counts: [] });
}

describe('QcEquipmentFolderPage', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is headed by the equipment’s name, with the way back to the shelf', async () => {
    const { fixture, root, httpMock } = await open({ body: FOLDER });
    flushHistory(httpMock);
    await fixture.whenStable();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('اکسترودر 1');
    expect(root.querySelector('a[href="/qc-equipment"]')?.textContent?.trim()).toBe(
      'بازگشت به پرونده‌ها',
    );
    expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe('فعال');
  });

  it('has the two sections in tabs, the records first', async () => {
    const { fixture, root, httpMock } = await open({ body: FOLDER });
    flushHistory(httpMock);
    await fixture.whenStable();

    expect(tabs(root).map((tab) => squeeze(tab.textContent))).toEqual([RECORDS, ASSIGNED]);
    expect(selectedTab(root)).toBe(RECORDS);
    expect(sectionHeadings(root)).toEqual([RECORDS]);
  });

  it('keeps the records’ filter while another tab is open', async () => {
    const { fixture, root, httpMock } = await open({ body: FOLDER });
    flushHistory(httpMock);
    await fixture.whenStable();
    const tracking = () =>
      Array.from(root.querySelectorAll('mat-form-field'))
        .find((field) => squeeze(field.querySelector('mat-label')?.textContent) === 'شماره ردیابی')!
        .querySelector('input')!;
    tracking().value = 'TR-10';
    tracking().dispatchEvent(new Event('input'));
    const narrowed = await vi.waitFor(() => {
      TestBed.inject(ApplicationRef).tick();
      return httpMock.expectOne(isHistory);
    });
    narrowed.flush({ executions: [], counts: [] });
    await fixture.whenStable();

    await openTab(fixture, ASSIGNED);
    await openTab(fixture, RECORDS);

    expect(tracking().value).toBe('TR-10');
    httpMock.expectNone(isHistory);
  });

  it('opens another folder on the records', async () => {
    const { fixture, root, httpMock } = await open({ body: FOLDER });
    flushHistory(httpMock);
    await fixture.whenStable();
    await openTab(fixture, ASSIGNED);

    fixture.componentRef.setInput('equipmentId', 'e2');
    TestBed.inject(ApplicationRef).tick();
    httpMock
      .expectOne({ method: 'GET', url: '/api/qc-equipment/e2' })
      .flush({ ...FOLDER, id: 'e2', name: 'اکسترودر 2' });
    // The new folder's sections mount a task later, then ask for their data.
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.inject(ApplicationRef).tick();
    httpMock
      .expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' })
      .flush({ equipment: [], activities: [], performers: [] });
    httpMock.expectOne(isHistory).flush({ executions: [], counts: [] });
    await fixture.whenStable();

    expect(selectedTab(root)).toBe(RECORDS);
  });

  it('keeps the folder, and the records’ filters, when a re-read fails — the error over it', async () => {
    const { fixture, root, httpMock } = await open({ body: FOLDER });
    flushHistory(httpMock);
    await fixture.whenStable();
    const reloadable = fixture.componentInstance as unknown as {
      equipmentResource: { reload(): void };
    };

    reloadable.equipmentResource.reload();
    TestBed.inject(ApplicationRef).tick();
    httpMock
      .expectOne({ method: 'GET', url: '/api/qc-equipment/e1' })
      .flush({ title: 'Server error' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('اکسترودر 1');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'پرونده QC تجهیز بارگذاری نشد.',
    );
    expect(sectionHeadings(root)).toEqual([RECORDS]);
    await openTab(fixture, ASSIGNED);
    expect(sectionHeadings(root)).toEqual([ASSIGNED]);
  });

  it('says an unknown equipment’s folder was not found, with no section', async () => {
    const { fixture, root } = await open({
      body: { type: PROBLEM.equipmentNotFound, status: 404 },
      status: 404,
    });
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain('این پرونده پیدا نشد.');
    expect(root.querySelector('section')).toBeNull();
  });
});
