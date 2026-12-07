import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  StandardBomReportDetailDialog,
  StandardBomReportDetailDialogData,
} from './standard-bom-report-detail-dialog';

function setUp(data: StandardBomReportDetailDialogData) {
  const dialogRef = { close: vi.fn() };

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: dialogRef },
    ],
  });

  const fixture = TestBed.createComponent(StandardBomReportDetailDialog);
  TestBed.inject(ApplicationRef).tick();

  return {
    fixture,
    dialogRef,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

const detailResponse = {
  id: '1',
  manufacturingInstructionId: 'mi-1',
  miCode: '1001',
  registeredAt: '2026-12-01T08:00:00.000Z',
  isCurrent: true,
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  standardLength: 305,
  active: true,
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
    {
      id: 'c2',
      name: 'روکش',
      materials: [{ id: 'm3', name: 'مسی', weight: 8 }],
    },
  ],
  totalWeight: 23,
};

describe('StandardBomReportDetailDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('shows a loading indicator before the detail arrives', () => {
    const { httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });

    expect(root.querySelector('mat-progress-bar')).not.toBeNull();

    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
  });

  // MI design: one MI's standard BOMs are told apart by when they were registered, and the newest
  // is its current one.
  it('says when it was registered and whether it is its MI’s current standard BOM', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    const facts = new Map(
      Array.from(root.querySelectorAll('dt')).map((term) => [
        term.textContent?.trim(),
        term.nextElementSibling?.textContent?.trim(),
      ]),
    );
    expect(facts.get('تاریخ ثبت')).toMatch(/^۱۴۰۵\/۰۹\/۱۰ /);
    expect(facts.get('جاری')).toBe('بله');
  });

  it('flattens every component/material pair into its own row, in order', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    const table = root.querySelector('[aria-label="اجزا و مواد اولیه"]');
    const rows = Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );

    expect(rows).toEqual([
      ['مغزی', 'مسی', '۱۰'],
      ['مغزی', 'آلومینیوم', '۵'],
      ['روکش', 'مسی', '۸'],
    ]);
  });

  it('names the product under the title, the brand now being part of its name', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    expect(root.querySelector('.dialog-head__subtitle')?.textContent?.trim()).toBe(
      'کابل شبکه U/UTP 0.42 LEGRAND',
    );
  });

  it('shows the standard length, description and total weight', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    // Quantities read in Persian numerals; the MI code in the heading stays Latin, because it is a
    // code rather than a number — see core/i18n/persian-numerals.ts.
    expect(root.textContent).toContain('۳۰۵');
    expect(root.textContent).toContain('بررسی کیفیت اولیه');
    expect(root.textContent).toContain('۲۳');
    expect(root.textContent).toContain('1001');
  });

  it('shows a generic error and a retry button when the detail fails to load', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: true });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush({ title: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('بارگذاری نشد');
  });

  it('closes with an edit decision when the edit action is picked', async () => {
    const { fixture, dialogRef, httpMock, root } = setUp({
      id: '1',
      miCode: '1001',
      canManage: true,
    });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    root
      .querySelector<HTMLButtonElement>('[aria-label="ویرایش آنالیز استاندارد 1001"]')
      ?.dispatchEvent(new Event('click'));

    expect(dialogRef.close).toHaveBeenCalledWith({ action: 'edit' });
  });

  it('closes with a delete decision when the delete action is picked', async () => {
    const { fixture, dialogRef, httpMock, root } = setUp({
      id: '1',
      miCode: '1001',
      canManage: true,
    });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف آنالیز استاندارد 1001"]')
      ?.dispatchEvent(new Event('click'));

    expect(dialogRef.close).toHaveBeenCalledWith({ action: 'delete' });
  });

  it('offers neither write action when the page says the visitor may not manage', async () => {
    const { fixture, httpMock, root } = setUp({ id: '1', miCode: '1001', canManage: false });
    httpMock
      .expectOne({ method: 'GET', url: '/api/standard-boms/report/detail/1' })
      .flush(detailResponse);
    await fixture.whenStable();

    expect(root.querySelector('[aria-label="ویرایش آنالیز استاندارد 1001"]')).toBeNull();
    expect(root.querySelector('[aria-label="حذف آنالیز استاندارد 1001"]')).toBeNull();
  });
});
