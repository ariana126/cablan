import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { SessionStore } from '../../core/identity/session-store';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { FileSaver } from '../../core/files/file-saver';
import { BomEditDetailsDialog } from './bom-edit-details-dialog';
import { BomFormDialog } from './bom-form-dialog';
import { BomPreviewDialog } from './bom-preview-dialog';
import { BomReportDetailDialog } from './bom-report-detail-dialog';
import { BomsPage } from './boms-page';
import { ConfirmDeleteBomDialog } from './confirm-delete-bom-dialog';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';
import { CheckboxFilterDialog } from '../../ui/checkbox-filter-dialog/checkbox-filter-dialog';
import { AppTimeFilter, timeFilterChipLabel } from '../../ui/time-filter-dialog/time-filter';
import {
  TimeFilterDialog,
  TimeFilterDialogData,
} from '../../ui/time-filter-dialog/time-filter-dialog';

const filterOptions = {
  orderNumbers: ['ORD-2001', 'ORD-2002'],
  trackingNumbers: ['TRK-3001', 'TRK-3002'],
  componentNames: ['مغزی', 'روکش'],
  miCodes: ['1001', '1002'],
  productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
  registeredByUsers: ['نیکروش', 'مصطفی'],
  approvalStatuses: ['approved', 'pending', 'rejected'],
  reviewers: ['مصطفی'],
};

/** The MIs the create/edit form picks from, as the page hands them over. */
const mis = [
  {
    id: 'mi-1',
    miCode: '1001',
    standardLength: 305,
    productId: 'product-1',
    productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
    productCode: '02/003/7',
    components: [],
    standardBomCount: 1,
    currentStandardBomId: 'standard-bom-1',
  },
];

/** What `GET /boms/:id` answers for `row1` — the superset the edit form is projected out of. */
const bom1Detail = {
  id: '1',
  standardBomId: 'standard-bom-1',
  miCode: '1001',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  standardLength: 305,
  orderNumber: 'ORD-2001',
  trackingNumber: 'TRK-3001',
  registeredBy: 'نیکروش',
  registeredAt: '2024-06-21T08:30:00.000Z',
  description: 'بررسی کیفیت اولیه',
  sampleLength: 25,
  totalWeight: 10,
  components: [
    { id: 'component-1', name: 'مغزی', materials: [{ id: 'material-1', name: 'مسی', weight: 10 }] },
  ],
};

/** The same daily BOM as the form dialog receives it — `bom1Detail` minus its display-only fields. */
const bom1 = {
  id: '1',
  miCode: '1001',
  standardBomId: 'standard-bom-1',
  orderNumber: 'ORD-2001',
  trackingNumber: 'TRK-3001',
  description: 'بررسی کیفیت اولیه',
  sampleLength: 25,
  components: [
    { id: 'component-1', name: 'مغزی', materials: [{ id: 'material-1', name: 'مسی', weight: 10 }] },
  ],
};

const row1 = {
  id: '1',
  orderNumber: 'ORD-2001',
  trackingNumber: 'TRK-3001',
  registeredAt: '2024-06-21T08:30:00.000Z',
  registeredBy: 'نیکروش',
  miCode: '1001',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  productCode: '02/003/7' as string | null,
  approvalStatus: 'approved',
  reviewedBy: 'مصطفی' as string | null,
};

/** A second, still-pending daily BOM — its reviewer cell must read a plain hyphen. */
const row2 = {
  ...row1,
  id: '2',
  orderNumber: 'ORD-2002',
  trackingNumber: 'TRK-3002',
  approvalStatus: 'pending',
  reviewedBy: null,
};

/** A third, rejected daily BOM — its reviewer is whoever rejected it. */
const row3 = {
  ...row1,
  id: '3',
  orderNumber: 'ORD-2003',
  trackingNumber: 'TRK-3003',
  approvalStatus: 'rejected',
  reviewedBy: 'یاشار',
};

/**
 * Renders the page for a signed-in user of `role`, defaulting to the کنترلگر the write actions
 * exist for. The role is resolved *before* the component is created, exactly as `guardedRoute` does
 * it in production — the page reads `CurrentUserStore.role()` synchronously to decide what to offer.
 */
async function setUp(role: Role = Role.qc_inspector) {
  localStorage.clear();

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });

  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.inject(SessionStore).store(fakeAccessToken());
  const pending = TestBed.inject(CurrentUserStore).load();
  httpMock
    .expectOne({ method: 'GET', url: '/api/users/me' })
    .flush({ id: '1', name: 'Sina Ghadrdan', username: 'sina.q', role });
  await pending;

  const fixture = TestBed.createComponent(BomsPage);
  TestBed.inject(ApplicationRef).tick();

  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
}

function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

/**
 * The two requests the page fires on load besides the report itself: the filter panel's distinct
 * values, and the MIs the create/edit form's «کد MI» is built from.
 */
function flushSupportingRequests(httpMock: HttpTestingController): void {
  httpMock
    .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
    .flush(filterOptions);
  httpMock
    .expectOne({ method: 'GET', url: '/api/manufacturing-instructions' })
    .flush({ items: mis });
}

function expectReportRequest(httpMock: HttpTestingController) {
  return httpMock.expectOne({ method: 'POST', url: '/api/boms/report' });
}

function flushInitial(httpMock: HttpTestingController, items = [row1], total = 1): void {
  flushSupportingRequests(httpMock);
  expectReportRequest(httpMock).flush({ items, total });
}

/** A column's filter button, by its accessible name «فیلتر {column}» (with a count once active). */
function filterButton(root: HTMLElement, column: string): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`button[aria-label^="فیلتر ${column}"]`);
}

/** A table row, by the order number in its first cell. */
function rowOf(root: HTMLElement, orderNumber: string): Element | undefined {
  return Array.from(root.querySelectorAll('tr.mat-mdc-row')).find(
    (candidate) =>
      candidate.querySelector('td.mat-column-orderNumber')?.textContent?.trim() === orderNumber,
  );
}

/** Opens a row's «عملیات بیشتر» menu — where edit, edit details, copy-id and delete live. */
function openRowMenu(root: HTMLElement, orderNumber: string): void {
  root
    .querySelector<HTMLButtonElement>(`[aria-label="عملیات بیشتر برای ${orderNumber}"]`)
    ?.dispatchEvent(new Event('click'));
  tick();
}

function menuItem(text: string): HTMLElement | undefined {
  return Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    (item) => item.textContent?.trim() === text,
  );
}

function chooseRowAction(root: HTMLElement, orderNumber: string, action: string): void {
  openRowMenu(root, orderNumber);
  menuItem(action)?.dispatchEvent(new Event('click'));
}

/** The accessible names of the active-filter strip's remove buttons, one per chip, in order. */
function removeFilterLabels(root: HTMLElement): (string | null)[] {
  return Array.from(
    root.querySelectorAll('[aria-label="فیلترهای فعال"] button[aria-label^="حذف فیلتر"]'),
  ).map((button) => button.getAttribute('aria-label'));
}

function findButton(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

/**
 * `Clipboard.copy` reaches for `document.execCommand`, which jsdom does not implement, and the
 * snackbar that confirms the copy would attach a real overlay. Both are stubbed so the assertion is
 * about what the row asked to copy.
 */
function stubClipboard() {
  vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(
    {} as MatSnackBarRef<TextOnlySnackBar>,
  );
  vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent').mockReturnValue(
    {} as MatSnackBarRef<unknown>,
  );

  return vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
}

describe('BomsPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('shows a loading indicator before the report arrives', async () => {
    const { httpMock, root } = await setUp();

    expect(root.querySelector('mat-progress-bar')).not.toBeNull();

    flushInitial(httpMock);
  });

  it('requests the first page with every filter field left unset', async () => {
    const { httpMock } = await setUp();

    flushSupportingRequests(httpMock);
    const request = expectReportRequest(httpMock);
    // An empty `filters` object is exactly as unfiltered as an absent one — every field inside it
    // is what the backend actually branches on (`BomReportGateway`'s own spec proves the per-field
    // omission this depends on).
    expect(request.request.body).toEqual({ page: 1, pageSize: 20, filters: {} });

    request.flush({ items: [row1], total: 1 });
  });

  it('renders every row, with the registered-at instant shown as Jalali text', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock);
    await fixture.whenStable();

    expect(root.textContent).toContain('ORD-2001');
    expect(root.textContent).toContain('TRK-3001');
    expect(root.textContent).toContain('نیکروش');
    expect(root.textContent).toContain('1001');
    expect(root.textContent).toContain('کابل شبکه U/UTP 0.42 LEGRAND');
    // 2024-06-21T08:30:00Z is 1403/04/01 08:30 in Jalali — the exact background-fixture instant this
    // feature area's own conversion round-trips against.
    expect(root.textContent).toContain('۱۴۰۳/۰۴/۰۱ ۰۸:۳۰');
  });

  // An order number titles each card, so `styles/_stacked-table.scss` shows «شماره سفارش» beside it.
  it('labels its card title on a phone', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock);
    await fixture.whenStable();

    expect(root.querySelector('table')?.classList).toContain('table--labelled-title');
  });

  it('shows exactly the nine business columns the feature specifies, in order', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock);
    await fixture.whenStable();

    const headers = Array.from(root.querySelectorAll('th')).map((th) => th.textContent?.trim());
    // The trailing «عملیات» is the actions column's screen-reader-only header, not a business
    // column: it holds no data and renders no visible text.
    expect(headers).toEqual([
      'شماره سفارش',
      'شماره ردیابی',
      'تاریخ و زمان ثبت',
      'کنترلگر',
      'کد MI',
      'نام محصول',
      'کد محصول',
      'وضعیت تایید',
      'تایید/رد کننده',
      'عملیات',
    ]);
  });

  it("shows each row's approval status in words and its reviewer, or a plain hyphen for none", async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock, [row1, row2, row3], 3);
    await fixture.whenStable();

    const cells = (column: string) =>
      Array.from(root.querySelectorAll(`td.mat-column-${column}`)).map((td) =>
        td.textContent?.trim(),
      );
    expect(cells('approvalStatus')).toEqual(['تایید', 'در انتظار تایید', 'عدم تایید']);
    expect(cells('reviewedBy')).toEqual(['مصطفی', '-', 'یاشار']);
    // Issue #113: text and icon, never colour alone.
    expect(
      Array.from(root.querySelectorAll('td.mat-column-approvalStatus app-approval-status-badge')),
    ).toHaveLength(3);
  });

  it("shows each row's product code beside its product name, or a plain hyphen for none", async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock, [row1, { ...row2, productCode: null }], 2);
    await fixture.whenStable();

    const codes = Array.from(root.querySelectorAll('td.mat-column-productCode')).map((td) =>
      td.textContent?.trim(),
    );
    expect(codes).toEqual(['02/003/7', '-']);
  });

  it('says what an export will hold: every analysis the filters and range let through', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock, [row1], 37);
    await fixture.whenStable();

    // Beside «خروجی اکسل» in the header's actions row, never a row of its own above the list: the
    // acceptance suite reads rows by hit-testing them at 1280×720, and a line of height above the
    // table pushed the second row below the fold.
    const scope = root.querySelector('app-page-header .page-header__actions .export-scope');
    expect(scope?.textContent?.trim()).toBe('خروجی: ۳۷ آنالیز مطابق فیلترها و بازه');
  });

  it('offers the approval statuses by their Persian names in the «وضعیت تایید» filter', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'وضعیت تایید')?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(CheckboxFilterDialog, {
      data: {
        fieldLabel: 'وضعیت تایید',
        options: [
          { value: 'approved', label: 'تایید' },
          { value: 'pending', label: 'در انتظار تایید' },
          { value: 'rejected', label: 'عدم تایید' },
        ],
        selectedValues: undefined,
      },
    });
  });

  it('offers «بدون تایید/رد کننده» beside the reviewers, so ticking every option really is no filter', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'تایید/رد کننده')?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(CheckboxFilterDialog, {
      data: {
        fieldLabel: 'تایید/رد کننده',
        options: [
          { value: 'مصطفی', label: 'مصطفی' },
          { value: '', label: 'بدون تایید/رد کننده' },
        ],
        selectedValues: undefined,
      },
    });
  });

  it('names the blank reviewer in words on its chip', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ selected: [''] }),
    } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'تایید/رد کننده')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row2], total: 1 });
    await fixture.whenStable();

    expect(root.textContent).toContain('تایید/رد کننده: بدون تایید/رد کننده');
  });

  // Issue #131: the date over its time, so the column takes the width of one, not both.
  it('shows the registered-at date over its time', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock, [row1], 1);
    await fixture.whenStable();

    const cell = root.querySelector('td.mat-column-registeredAt')!;
    expect(
      Array.from(cell.querySelectorAll('.registered-at > span')).map((span) =>
        span.textContent?.trim(),
      ),
    ).toEqual(['۱۴۰۳/۰۴/۰۱', '۰۸:۳۰']);
    expect(cell.textContent?.replace(/\s+/g, ' ').trim()).toBe('۱۴۰۳/۰۴/۰۱ ۰۸:۳۰');
  });

  // Issue #131: what a narrower sheet drops first — each is still in the row's details.
  it('marks «کنترلگر», «کد MI» and «تایید/رد کننده» as the columns a narrow sheet may hide', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock, [row1], 1);
    await fixture.whenStable();

    const secondary = (selector: string) =>
      Array.from(root.querySelectorAll(selector))
        .filter((cell) => cell.classList.contains('column--secondary'))
        .map((cell) => cell.textContent?.trim());
    expect(secondary('th')).toEqual(['کنترلگر', 'کد MI', 'تایید/رد کننده']);
    expect(secondary('td')).toEqual(['نیکروش', '1001', 'مصطفی']);
  });

  it('keeps every row action reachable when the table is wider than its sheet', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    // Pinned to the table's inline-end edge, so a horizontally scrolled sheet never hides it.
    const actionCells = Array.from(root.querySelectorAll('.mat-column-actions'));
    expect(actionCells.length).toBeGreaterThan(0);
    expect(actionCells.every((cell) => cell.classList.contains('mat-mdc-table-sticky'))).toBe(true);
  });

  it('filters by approval status and reviewer, naming the status in words on its chip', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    open.mockReturnValueOnce({
      afterClosed: () => of({ selected: ['approved'] }),
    } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'وضعیت تایید')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    open.mockReturnValueOnce({
      afterClosed: () => of({ selected: ['مصطفی'] }),
    } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'تایید/رد کننده')?.dispatchEvent(new Event('click'));
    tick();
    const request = expectReportRequest(httpMock);
    expect(request.request.body.filters).toEqual({
      approvalStatuses: ['approved'],
      reviewers: ['مصطفی'],
    });
    request.flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    expect(root.textContent).toContain('وضعیت تایید: تایید');
    expect(root.textContent).toContain('تایید/رد کننده: مصطفی');

    vi.spyOn(TestBed.inject(FileSaver), 'save').mockReturnValue(undefined);
    chooseExportFormat(root, 1);
    const exportRequest = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
    expect(exportRequest.request.body.filters).toEqual({
      approvalStatuses: ['approved'],
      reviewers: ['مصطفی'],
    });
    exportRequest.flush(new Blob());
  });

  it('shows an empty-state message when nothing matches', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock, [], 0);
    await fixture.whenStable();

    expect(root.textContent).toContain('هیچ آنالیز روزانه‌ای یافت نشد');
  });

  it('shows a generic error and a retry button when the report fails to load', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushSupportingRequests(httpMock);
    expectReportRequest(httpMock).flush(
      { title: 'Internal Server Error' },
      { status: 500, statusText: 'Server Error' },
    );
    await fixture.whenStable();

    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('بارگذاری نشد');
    expect(root.querySelector('table')).toBeNull();

    findButton(root, 'تلاش دوباره')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
  });

  it('requests a later page with the paginator-chosen page size', async () => {
    const { fixture, httpMock, root } = await setUp();

    flushInitial(httpMock, [row1], 87);
    await fixture.whenStable();

    const nextPageButton = root.querySelector<HTMLButtonElement>(
      'button.mat-mdc-paginator-navigation-next',
    );
    nextPageButton?.dispatchEvent(new Event('click'));
    tick();

    const request = expectReportRequest(httpMock);
    expect(request.request.body).toEqual({ page: 2, pageSize: 20, filters: {} });

    request.flush({ items: [], total: 87 });
  });

  // Issue #142: the brand is part of the product's name now, so «نام محصول» is how to narrow by it.
  it('offers a filter per filterable field, «نام محصول» among them and no «برند»', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const labels = Array.from(
      root.querySelectorAll<HTMLButtonElement>('button[aria-label^="فیلتر "]'),
    ).map((button) => button.getAttribute('aria-label'));
    expect(labels).toEqual([
      'فیلتر شماره سفارش',
      'فیلتر شماره ردیابی',
      'فیلتر نام جز',
      'فیلتر کد MI',
      'فیلتر نام محصول',
      'فیلتر کنترلگر',
      'فیلتر وضعیت تایید',
      'فیلتر تایید/رد کننده',
      'فیلتر بازه زمانی',
    ]);
  });

  it('opens a filter dialog seeded with every distinct value and no prior selection', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(CheckboxFilterDialog, {
      data: {
        fieldLabel: 'نام جز',
        options: filterOptions.componentNames.map((value) => ({ value, label: value })),
        selectedValues: undefined,
      },
    });
  });

  it('re-requests the report with the applied filter and resets to the first page', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['مغزی'] }),
    } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();

    const request = expectReportRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { componentNames: ['مغزی'] },
    });

    request.flush({ items: [row1], total: 1 });
  });

  describe('the order-number and tracking-number filters', () => {
    const columns = [
      { label: 'شماره سفارش', key: 'orderNumbers', values: filterOptions.orderNumbers },
      { label: 'شماره ردیابی', key: 'trackingNumbers', values: filterOptions.trackingNumbers },
    ] as const;

    for (const column of columns) {
      it(`offers every distinct ${column.key} value as itself in the «${column.label}» filter`, async () => {
        const { fixture, httpMock, root } = await setUp();
        flushInitial(httpMock);
        await fixture.whenStable();

        const openSpy = vi
          .spyOn(TestBed.inject(MatDialog), 'open')
          .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

        const button = filterButton(root, column.label);
        expect(button?.getAttribute('aria-label')).toBe(`فیلتر ${column.label}`);
        button?.dispatchEvent(new Event('click'));

        expect(openSpy).toHaveBeenCalledWith(CheckboxFilterDialog, {
          data: {
            fieldLabel: column.label,
            options: column.values.map((value) => ({ value, label: value })),
            selectedValues: undefined,
          },
        });
      });

      it(`narrows the report to the chosen ${column.key}, shows a chip per value and counts them on the button`, async () => {
        const { fixture, httpMock, root } = await setUp();
        flushInitial(httpMock);
        await fixture.whenStable();

        vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
          afterClosed: () => of({ selected: [column.values[1]] }),
        } as MatDialogRef<unknown, unknown>);

        filterButton(root, column.label)?.dispatchEvent(new Event('click'));
        tick();

        const request = expectReportRequest(httpMock);
        expect(request.request.body).toEqual({
          page: 1,
          pageSize: 20,
          filters: { [column.key]: [column.values[1]] },
        });
        request.flush({ items: [row2], total: 1 });
        await fixture.whenStable();

        expect(filterButton(root, column.label)?.getAttribute('aria-label')).toBe(
          `فیلتر ${column.label}، ۱ مقدار انتخاب شده`,
        );
        expect(removeFilterLabels(root)).toEqual([
          `حذف فیلتر ${column.label}: ${column.values[1]}`,
        ]);
      });

      it(`sends an unticked-everything «${column.label}» as an empty list, matching nothing`, async () => {
        const { fixture, httpMock, root } = await setUp();
        flushInitial(httpMock);
        await fixture.whenStable();

        vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
          afterClosed: () => of({ selected: [] }),
        } as MatDialogRef<unknown, unknown>);

        filterButton(root, column.label)?.dispatchEvent(new Event('click'));
        tick();

        const request = expectReportRequest(httpMock);
        expect(request.request.body.filters).toEqual({ [column.key]: [] });
        request.flush({ items: [], total: 0 });
      });
    }

    it('exports with the same order-number and tracking-number filters as the list', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock);
      await fixture.whenStable();
      vi.spyOn(TestBed.inject(FileSaver), 'save').mockReturnValue(undefined);

      const openSpy = vi.spyOn(TestBed.inject(MatDialog), 'open');
      openSpy.mockReturnValueOnce({
        afterClosed: () => of({ selected: ['ORD-2001'] }),
      } as MatDialogRef<unknown, unknown>);
      filterButton(root, 'شماره سفارش')?.dispatchEvent(new Event('click'));
      tick();
      expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
      await fixture.whenStable();

      openSpy.mockReturnValueOnce({
        afterClosed: () => of({ selected: ['TRK-3001'] }),
      } as MatDialogRef<unknown, unknown>);
      filterButton(root, 'شماره ردیابی')?.dispatchEvent(new Event('click'));
      tick();
      expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
      await fixture.whenStable();

      chooseExportFormat(root, 0);

      const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(request.request.body.filters).toEqual({
        orderNumbers: ['ORD-2001'],
        trackingNumbers: ['TRK-3001'],
      });
      request.flush(new Blob(['xlsx']));
      await fixture.whenStable();
    });
  });

  it('keeps the «کنترلگر» filter beside the new ones', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    expect(filterButton(root, 'کنترلگر')?.getAttribute('aria-label')).toBe('فیلتر کنترلگر');
  });

  it('opens with the page title as its one level-one heading and the list as a named region', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelector('h1')?.textContent?.trim()).toBe('آنالیز های روزانه');
    const sheet = root.querySelector('section[aria-labelledby]');
    expect(root.querySelector(`#${sheet?.getAttribute('aria-labelledby')}`)?.textContent).toBe(
      'فهرست آنالیزها',
    );
  });

  it('counts the results in Persian digits in the sheet bar', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock, [row1], 1);
    await fixture.whenStable();

    expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe('۱ نتیجه');
  });

  it('shows an applied filter as a chip, and removing the chip lifts that filter', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['مغزی'] }),
    } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    expect(root.textContent).toContain('نام جز: مغزی');
    expect(filterButton(root, 'نام جز')?.getAttribute('aria-label')).toBe(
      'فیلتر نام جز، ۱ مقدار انتخاب شده',
    );

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف فیلتر نام جز: مغزی"]')
      ?.dispatchEvent(new Event('click'));
    tick();
    const request = expectReportRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20, filters: {} });
    request.flush({ items: [row1], total: 1 });
  });

  it('shows each of several values chosen for one column as its own chip', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['روکش', 'مغزی'] }),
    } as MatDialogRef<unknown, unknown>);

    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    expect(removeFilterLabels(root)).toEqual(['حذف فیلتر نام جز: روکش', 'حذف فیلتر نام جز: مغزی']);
  });

  it('removing one value’s chip keeps the column’s other values filtered', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['روکش', 'مغزی'] }),
    } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف فیلتر نام جز: روکش"]')
      ?.dispatchEvent(new Event('click'));
    tick();

    const request = expectReportRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { componentNames: ['مغزی'] },
    });
    request.flush({ items: [row1], total: 1 });
    await fixture.whenStable();
    expect(removeFilterLabels(root)).toEqual(['حذف فیلتر نام جز: مغزی']);
  });

  it('offers to clear the filters from the empty state only while some are on', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock, [], 0);
    await fixture.whenStable();
    expect(findButton(root, 'پاک کردن فیلترها')).toBeUndefined();

    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['روکش'] }),
    } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [], total: 0 });
    await fixture.whenStable();

    expect(findButton(root, 'پاک کردن فیلترها')).toBeDefined();
  });

  describe('the time filter', () => {
    const SHIFTS = [
      { date: '1403/04/01', name: 'صبح' },
      { date: '1403/05/01', name: 'صبح' },
    ];
    const TWO_MORNINGS: AppTimeFilter = { kind: 'shifts', shifts: SHIFTS };
    const RANGE: AppTimeFilter = {
      kind: 'range',
      from: '2024-06-21T04:30:00.000Z',
      to: '2024-06-22T16:30:00.000Z',
    };
    const chipOf = (filter: AppTimeFilter) => `حذف فیلتر ${timeFilterChipLabel(filter)}`;

    async function openPage() {
      const page = await setUp();
      flushInitial(page.httpMock, [row1], 87);
      await page.fixture.whenStable();
      return page;
    }

    /** Opens a filter's dialog, which answers with `result` at once. */
    function choose(root: HTMLElement, column: string, result: unknown) {
      const openSpy = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);
      filterButton(root, column)?.click();
      tick();
      return openSpy;
    }

    const dataOf = (openSpy: ReturnType<typeof choose>) =>
      openSpy.mock.lastCall?.[1]?.data as TimeFilterDialogData;

    function bodyOfNextReport(httpMock: HttpTestingController): unknown {
      const request = expectReportRequest(httpMock);
      request.flush({ items: [row1], total: 87 });
      return request.request.body;
    }

    it('is one button beside the other filters, with no date band on the page', async () => {
      const { root } = await openPage();

      const button = filterButton(root, 'بازه زمانی');
      expect(button?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
      expect(button?.closest('[role="group"]')?.getAttribute('aria-label')).toBe('فیلترهای گزارش');
      expect(root.querySelector('form')).toBeNull();
      expect(findButton(root, 'اعمال بازه')).toBeUndefined();
      expect(findButton(root, 'روز قبلی')).toBeUndefined();
    });

    it('lists the daily BOMs of the chosen shifts from the first page, and exports the same', async () => {
      const { fixture, httpMock, root } = await openPage();
      vi.spyOn(TestBed.inject(FileSaver), 'save').mockReturnValue(undefined);
      choose(root, 'نام جز', { selected: ['مغزی'] });
      bodyOfNextReport(httpMock);
      await fixture.whenStable();
      root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
      tick();
      expect(bodyOfNextReport(httpMock)).toMatchObject({ page: 2 });
      await fixture.whenStable();

      const openSpy = choose(root, 'بازه زمانی', TWO_MORNINGS);

      expect(openSpy).toHaveBeenCalledWith(TimeFilterDialog, expect.anything());
      expect(dataOf(openSpy).current).toBeUndefined();
      const filters = { componentNames: ['مغزی'], shifts: SHIFTS };
      expect(bodyOfNextReport(httpMock)).toEqual({ page: 1, pageSize: 20, filters });
      await fixture.whenStable();

      openSpy.mockRestore();
      chooseExportFormat(root, 0);
      const exported = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
      expect(exported.request.body.filters).toEqual(filters);
      exported.flush(new Blob(['xlsx']));
      await fixture.whenStable();
    });

    it('counts its shifts on the button and has one chip, which lifts it from the first page', async () => {
      const { fixture, httpMock, root } = await openPage();
      choose(root, 'بازه زمانی', TWO_MORNINGS);
      bodyOfNextReport(httpMock);
      await fixture.whenStable();
      root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
      tick();
      bodyOfNextReport(httpMock);
      await fixture.whenStable();

      expect(filterButton(root, 'بازه زمانی')?.getAttribute('aria-label')).toBe(
        'فیلتر بازه زمانی، ۲ مقدار انتخاب شده',
      );
      expect(removeFilterLabels(root)).toEqual([chipOf(TWO_MORNINGS)]);
      root.querySelector<HTMLButtonElement>(`[aria-label="${chipOf(TWO_MORNINGS)}"]`)?.click();
      tick();

      expect(bodyOfNextReport(httpMock)).toEqual({ page: 1, pageSize: 20, filters: {} });
      await fixture.whenStable();
      expect(removeFilterLabels(root)).toEqual([]);
    });

    it('lists a free range by its bounds, in place of the shifts before it', async () => {
      const { httpMock, root } = await openPage();
      choose(root, 'بازه زمانی', TWO_MORNINGS);
      bodyOfNextReport(httpMock);
      choose(root, 'بازه زمانی', RANGE);

      expect(bodyOfNextReport(httpMock)).toEqual({
        page: 1,
        pageSize: 20,
        filters: { registeredAtFrom: RANGE.from, registeredAtTo: RANGE.to },
      });
    });

    it('reopens on the filter in use, and a cancel keeps it', async () => {
      const { httpMock, root } = await openPage();
      choose(root, 'بازه زمانی', TWO_MORNINGS);
      bodyOfNextReport(httpMock);

      // «انصراف» closes with an empty string, Escape with nothing.
      expect(dataOf(choose(root, 'بازه زمانی', '')).current).toEqual(TWO_MORNINGS);
      httpMock.expectNone({ method: 'POST', url: '/api/boms/report' });
    });

    it('is cleared with every other filter from an empty list', async () => {
      const { fixture, httpMock, root } = await openPage();
      choose(root, 'بازه زمانی', TWO_MORNINGS);
      expectReportRequest(httpMock).flush({ items: [], total: 0 });
      await fixture.whenStable();

      findButton(root, 'پاک کردن فیلترها')?.click();
      tick();

      expect(bodyOfNextReport(httpMock)).toEqual({ page: 1, pageSize: 20, filters: {} });
    });

    it('gives its dialog the shift calendar to read', async () => {
      const { httpMock, root } = await openPage();
      const { loadDays, loadPreset } = dataOf(choose(root, 'بازه زمانی', undefined));

      loadDays('2024-06-21', '2024-07-21').subscribe();
      httpMock.expectOne('/api/shift-calendar/days?from=2024-06-21&to=2024-07-21').flush([]);
      loadPreset('previous').subscribe();
      httpMock.expectOne('/api/shift-calendar/recent-shifts?preset=previous').flush([]);
    });
  });

  it('opens the detail dialog for the row its button was clicked on', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    root
      .querySelector<HTMLButtonElement>('[aria-label="جزئیات ORD-2001"]')
      ?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(BomReportDetailDialog, {
      data: { id: '1', orderNumber: 'ORD-2001', canManage: true },
    });
  });

  /** Opens the «خروجی اکسل» menu and picks the format at `index` (0 «هر مواد اولیه یک ردیف», 1
   * the one-row-per-analysis layout). */
  function chooseExportFormat(root: HTMLElement, index: number): void {
    findButton(root, 'خروجی اکسل')?.dispatchEvent(new Event('click'));
    tick();
    const items = document.body.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-item');
    items[index]?.dispatchEvent(new Event('click'));
  }

  it('downloads the server-built workbook of the filtered list, in the chosen format', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const saveSpy = vi.spyOn(TestBed.inject(FileSaver), 'save').mockReturnValue(undefined);

    // Apply a filter first — the export must respect it, and must never fall back to page/pageSize.
    const dialog = TestBed.inject(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({
      afterClosed: () => of({ selected: ['مغزی'] }),
    } as MatDialogRef<unknown, unknown>);
    filterButton(root, 'نام جز')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    chooseExportFormat(root, 1);

    const request = httpMock.expectOne({ method: 'POST', url: '/api/boms/report/export' });
    expect(request.request.body).toEqual({
      format: 'perBom',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      filters: { componentNames: ['مغزی'] },
    });
    tick();
    expect(findButton(root, 'خروجی اکسل')?.disabled).toBe(true);

    const workbook = new Blob(['xlsx']);
    request.flush(workbook, {
      headers: { 'Content-Disposition': "attachment; filename*=UTF-8''%DA%AF.xlsx" },
    });
    await fixture.whenStable();

    expect(saveSpy).toHaveBeenCalledWith(workbook, 'گ.xlsx');
    expect(findButton(root, 'خروجی اکسل')?.disabled).toBe(false);
  });

  it('tells the visitor when the export fails, and lets them try again', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const saveSpy = vi.spyOn(TestBed.inject(FileSaver), 'save').mockReturnValue(undefined);
    const snackBarSpy = vi
      .spyOn(TestBed.inject(MatSnackBar), 'open')
      .mockReturnValue({} as MatSnackBarRef<TextOnlySnackBar>);

    chooseExportFormat(root, 0);
    httpMock
      .expectOne({ method: 'POST', url: '/api/boms/report/export' })
      .flush(new Blob(['{}']), { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(saveSpy).not.toHaveBeenCalled();
    expect(snackBarSpy).toHaveBeenCalledWith('خروجی اکسل گرفته نشد.', 'باشه', { duration: 5000 });
    expect(findButton(root, 'خروجی اکسل')?.disabled).toBe(false);
  });

  /** Every dialog the page opens answers `results.get(component)`, or closes with nothing. */
  function stubDialogs(results: Map<unknown, unknown>) {
    return vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockImplementation(
        (component) =>
          ({ afterClosed: () => of(results.get(component)) }) as MatDialogRef<unknown, unknown>,
      );
  }

  it('opens the create dialog and reloads the list once a daily BOM is registered', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushSupportingRequests(httpMock);
    expectReportRequest(httpMock).flush({ items: [], total: 0 });
    await fixture.whenStable();

    const openSpy = stubDialogs(new Map([[BomFormDialog, 'new-bom']]));

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();

    expect(openSpy).toHaveBeenCalledWith(BomFormDialog, {
      data: { mode: 'create', mis },
    });

    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    expect(root.textContent).toContain('ORD-2001');
  });

  it('previews the newly registered daily BOM once it is registered', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogs(new Map([[BomFormDialog, 'new-bom']]));

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();

    expect(openSpy).toHaveBeenCalledWith(BomPreviewDialog, { data: { id: 'new-bom' } });
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
  });

  it('opens no preview when the create dialog is dismissed', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogs(new Map());

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalledWith(BomPreviewDialog, expect.anything());
  });

  it('changes nothing more when the preview is confirmed', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogs(new Map([[BomFormDialog, 'new-bom']]));

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });

    // The form, then the preview — and nothing after it: no fetch, no second form.
    expect(openSpy).toHaveBeenCalledTimes(2);
    httpMock.expectNone({ method: 'GET', url: '/api/boms/new-bom' });
  });

  it('opens the edit form for the new daily BOM from its preview, the way a row edit does', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    // The form registers daily BOM 1 (and, reopened in edit mode, saves it); the preview asks to edit.
    const openSpy = stubDialogs(
      new Map<unknown, unknown>([
        [BomFormDialog, '1'],
        [BomPreviewDialog, 'edit'],
      ]),
    );

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    httpMock.expectOne({ method: 'GET', url: '/api/boms/1' }).flush(bom1Detail);
    tick();

    expect(openSpy).toHaveBeenLastCalledWith(BomFormDialog, {
      data: { mode: 'edit', bom: bom1, approvalStatus: 'pending', mis },
    });
    // The edit saved, so the list re-reads — the same handling as a row edit.
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
  });

  it('reports a failed fetch of the previewed daily BOM instead of opening an empty form', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogs(
      new Map<unknown, unknown>([
        [BomFormDialog, 'new-bom'],
        [BomPreviewDialog, 'edit'],
      ]),
    );
    const snackBarSpy = vi
      .spyOn(TestBed.inject(MatSnackBar), 'open')
      .mockReturnValue({} as MatSnackBarRef<TextOnlySnackBar>);

    findButton(root, 'افزودن آنالیز روزانه')?.dispatchEvent(new Event('click'));
    tick();
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });

    httpMock
      .expectOne({ method: 'GET', url: '/api/boms/new-bom' })
      .flush({ title: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });
    tick();

    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(snackBarSpy).toHaveBeenCalledWith('آنالیز روزانه برای ویرایش بارگذاری نشد.', 'باشه', {
      duration: 5000,
    });
  });

  it('fetches the whole daily BOM before opening the edit dialog for the row clicked', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown, boolean>);

    chooseRowAction(root, 'ORD-2001', 'ویرایش');

    // The row itself carries neither the composition nor the standard BOM's id, so the form cannot
    // be opened from it.
    expect(openSpy).not.toHaveBeenCalled();

    httpMock.expectOne({ method: 'GET', url: '/api/boms/1' }).flush(bom1Detail);
    tick();

    expect(openSpy).toHaveBeenCalledWith(BomFormDialog, {
      data: { mode: 'edit', bom: bom1, approvalStatus: 'pending', mis },
    });
  });

  it('reports a failed edit fetch instead of opening an empty form', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi.spyOn(dialog, 'open');
    const snackBar = TestBed.inject(MatSnackBar);
    const snackBarSpy = vi
      .spyOn(snackBar, 'open')
      .mockReturnValue({} as MatSnackBarRef<TextOnlySnackBar>);

    chooseRowAction(root, 'ORD-2001', 'ویرایش');

    httpMock
      .expectOne({ method: 'GET', url: '/api/boms/1' })
      .flush({ title: 'Internal Server Error' }, { status: 500, statusText: 'Server Error' });
    tick();

    expect(openSpy).not.toHaveBeenCalled();
    expect(snackBarSpy).toHaveBeenCalled();
  });

  it('opens the delete confirmation for the row its button was clicked on', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown, boolean>);

    chooseRowAction(root, 'ORD-2001', 'حذف');

    expect(openSpy).toHaveBeenCalledWith(ConfirmDeleteBomDialog, {
      data: { bom: { id: '1', orderNumber: 'ORD-2001' } },
    });
  });

  it('opens the edit form from the detail card without re-fetching the daily BOM', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi.spyOn(dialog, 'open').mockImplementation(
      (component) =>
        ({
          afterClosed: () =>
            of(
              component === BomReportDetailDialog ? { action: 'edit', detail: bom1Detail } : false,
            ),
        }) as MatDialogRef<unknown, unknown>,
    );

    root
      .querySelector<HTMLButtonElement>('[aria-label="جزئیات ORD-2001"]')
      ?.dispatchEvent(new Event('click'));
    tick();

    // The card had already fetched it to render the composition — no second `GET /boms/:id`.
    // (This fixture's card detail carries no review status, so the form is told none.)
    expect(openSpy).toHaveBeenCalledWith(BomFormDialog, {
      data: { mode: 'edit', bom: bom1, approvalStatus: undefined, mis },
    });
  });

  it('opens the delete confirmation from the detail card', async () => {
    const { fixture, httpMock, root } = await setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi.spyOn(dialog, 'open').mockImplementation(
      (component) =>
        ({
          afterClosed: () => of(component === BomReportDetailDialog ? { action: 'delete' } : false),
        }) as MatDialogRef<unknown, unknown>,
    );

    root
      .querySelector<HTMLButtonElement>('[aria-label="جزئیات ORD-2001"]')
      ?.dispatchEvent(new Event('click'));
    tick();

    expect(openSpy).toHaveBeenCalledWith(ConfirmDeleteBomDialog, {
      data: { bom: { id: '1', orderNumber: 'ORD-2001' } },
    });
  });
  it('offers every write action to Management, as it does to the کنترلگر every other test uses', async () => {
    const { fixture, httpMock, root } = await setUp(Role.management);
    flushInitial(httpMock);
    await fixture.whenStable();

    expect(findButton(root, 'افزودن آنالیز روزانه')).toBeDefined();
    openRowMenu(root, 'ORD-2001');
    expect(menuItem('ویرایش')).toBeDefined();
    expect(menuItem('حذف')).toBeDefined();
  });

  it('withholds every write action from a Reporter, and the list from nobody', async () => {
    const { fixture, httpMock, root } = await setUp(Role.reporter);
    // Only the filter options: the MIs feed the create/edit form, and a
    // Reporter never opens it.
    httpMock
      .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
      .flush(filterOptions);
    httpMock.expectNone({ method: 'GET', url: '/api/manufacturing-instructions' });
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    // Every production role may browse, so the list, the filters and the export all stay.
    expect(root.textContent).toContain('ORD-2001');
    expect(findButton(root, 'خروجی اکسل')).toBeDefined();
    expect(root.querySelector('[aria-label="جزئیات ORD-2001"]')).not.toBeNull();

    expect(findButton(root, 'افزودن آنالیز روزانه')).toBeUndefined();
    // The overflow menu stays for the id (any role may copy it) but offers no write action.
    openRowMenu(root, 'ORD-2001');
    expect(menuItem('کپی شناسه')).toBeDefined();
    expect(menuItem('ویرایش')).toBeUndefined();
    expect(menuItem('حذف')).toBeUndefined();
  });

  it('tells the detail card to hide the write actions from a Reporter too', async () => {
    const { fixture, httpMock, root } = await setUp(Role.reporter);
    httpMock
      .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
      .flush(filterOptions);
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    root
      .querySelector<HTMLButtonElement>('[aria-label="جزئیات ORD-2001"]')
      ?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(BomReportDetailDialog, {
      data: { id: '1', orderNumber: 'ORD-2001', canManage: false },
    });
  });

  it('copies a row id to the clipboard for every role, write actions or not', async () => {
    const { fixture, httpMock, root } = await setUp(Role.reporter);
    httpMock
      .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
      .flush(filterOptions);
    expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
    await fixture.whenStable();

    const copy = stubClipboard();

    chooseRowAction(root, 'ORD-2001', 'کپی شناسه');

    expect(copy).toHaveBeenCalledWith(row1.id);
  });

  describe('«نمونه گیری مجدد»', () => {
    /** The latest daily BOM of its tracking number, rejected — the one row the API marks. */
    const resamplableRow = { ...row3, resamplable: true };

    /** A row's re-sample button: a small text button reading «نمونه گیری مجدد» (issue #135). */
    function resampleButton(root: HTMLElement, orderNumber: string): HTMLButtonElement | undefined {
      return Array.from(rowOf(root, orderNumber)?.querySelectorAll('button') ?? []).find(
        (button) => button.textContent?.trim() === 'نمونه گیری مجدد',
      );
    }

    it('is offered in the actions of a row the API marks resamplable, and only there', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [row1, row2, resamplableRow], 3);
      await fixture.whenStable();

      const button = resampleButton(root, 'ORD-2003');
      expect(button?.closest('td')?.classList.contains('mat-column-actions')).toBe(true);
      expect(resampleButton(root, 'ORD-2001')).toBeUndefined();
      expect(resampleButton(root, 'ORD-2002')).toBeUndefined();
    });

    it('is named by its visible words and points at the row’s order number to tell rows apart', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [resamplableRow], 1);
      await fixture.whenStable();

      const button = resampleButton(root, 'ORD-2003');
      // Issue #135: a small text button, so the words are on screen — no tooltip, and no
      // aria-label standing in for them.
      expect(button?.classList.contains('button--small')).toBe(true);
      expect(button?.hasAttribute('aria-label')).toBe(false);
      expect(button?.classList.contains('mat-mdc-tooltip-trigger')).toBe(false);
      const describedBy = button?.getAttribute('aria-describedby') ?? '';
      expect(describedBy).not.toBe('');
      expect(root.querySelector(`[id="${describedBy}"]`)?.textContent?.trim()).toBe('ORD-2003');
    });

    it('is withheld from a Reporter, who may not register daily BOMs', async () => {
      const { fixture, httpMock, root } = await setUp(Role.reporter);
      httpMock
        .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
        .flush(filterOptions);
      expectReportRequest(httpMock).flush({ items: [resamplableRow], total: 1 });
      await fixture.whenStable();

      expect(resampleButton(root, 'ORD-2003')).toBeUndefined();
    });

    it('opens the daily-BOM form in resample mode for that row, then reloads and previews the new one', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [resamplableRow], 1);
      await fixture.whenStable();

      const openSpy = stubDialogs(new Map([[BomFormDialog, 'new-bom']]));

      resampleButton(root, 'ORD-2003')?.dispatchEvent(new Event('click'));
      tick();

      expect(openSpy).toHaveBeenCalledWith(BomFormDialog, {
        data: {
          mode: 'resample',
          source: {
            id: '3',
            orderNumber: 'ORD-2003',
            trackingNumber: 'TRK-3003',
            miCode: '1001',
          },
          mis,
        },
      });
      expect(openSpy).toHaveBeenCalledWith(BomPreviewDialog, { data: { id: 'new-bom' } });

      // The re-read is what takes the button off the old row: it is no longer the latest.
      expectReportRequest(httpMock).flush({
        items: [{ ...row3, resamplable: false }],
        total: 1,
      });
      await fixture.whenStable();

      expect(resampleButton(root, 'ORD-2003')).toBeUndefined();
    });

    it('neither reloads nor previews when the form is dismissed', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [resamplableRow], 1);
      await fixture.whenStable();

      const openSpy = stubDialogs(new Map());

      resampleButton(root, 'ORD-2003')?.dispatchEvent(new Event('click'));
      tick();

      expect(openSpy).toHaveBeenCalledTimes(1);
      httpMock.expectNone({ method: 'POST', url: '/api/boms/report' });
    });
  });

  describe('«جزئیات ویرایش»', () => {
    const editHistory = [
      {
        editedBy: 'نیکروش',
        editedAt: '2024-09-05T06:30:00.000Z',
        reason: 'خطای ترازو',
        heading: 'کاربر نیکروش در 1403/06/15 ساعت 10:00 به علت خطای ترازو تغییرات زیر را انجام داد',
        changes: ['وزن جز مغزی مواد اولیه مسی از 3 به 2 تغییر کرد'],
      },
    ];
    const editedRow = { ...row1, editHistory };

    // Issue #135: an item of the row's «عملیات بیشتر» menu, beside the other read actions — not a
    // button of its own in the row.
    it('is an item of the row menu of a row with edit details, after «ویرایش»', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [editedRow], 1);
      await fixture.whenStable();

      openRowMenu(root, 'ORD-2001');

      const items = Array.from(document.body.querySelectorAll('[role="menuitem"]')).map((item) =>
        item.textContent?.trim(),
      );
      expect(items).toEqual(['ویرایش', 'جزئیات ویرایش', 'کپی شناسه', 'حذف']);
    });

    it('is left out of the row menu of a row without edit details', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [row2], 1);
      await fixture.whenStable();

      openRowMenu(root, 'ORD-2002');

      expect(menuItem('کپی شناسه')).toBeDefined();
      expect(menuItem('جزئیات ویرایش')).toBeUndefined();
    });

    it('is no longer a button of its own in the row', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [editedRow], 1);
      await fixture.whenStable();

      const rowButtons = Array.from(rowOf(root, 'ORD-2001')?.querySelectorAll('button') ?? []);
      expect(rowButtons.length).toBeGreaterThan(0);
      expect(
        rowButtons.filter(
          (button) =>
            button.getAttribute('aria-label') === 'جزئیات ویرایش' ||
            button.textContent?.trim() === 'جزئیات ویرایش',
        ),
      ).toEqual([]);
    });

    it('is offered to a Reporter too, who may read every daily BOM', async () => {
      const { fixture, httpMock, root } = await setUp(Role.reporter);
      httpMock
        .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
        .flush(filterOptions);
      expectReportRequest(httpMock).flush({ items: [editedRow], total: 1 });
      await fixture.whenStable();

      openRowMenu(root, 'ORD-2001');

      expect(menuItem('جزئیات ویرایش')).toBeDefined();
    });

    it('opens the edit-details dialog on that row’s edit details, handing focus back to the row’s menu button', async () => {
      const { fixture, httpMock, root } = await setUp();
      flushInitial(httpMock, [editedRow], 1);
      await fixture.whenStable();

      const openSpy = stubDialogs(new Map());

      chooseRowAction(root, 'ORD-2001', 'جزئیات ویرایش');
      tick();

      // The item is gone with the menu, so the dialog hands focus back to the menu's trigger.
      expect(openSpy).toHaveBeenCalledWith(BomEditDetailsDialog, {
        data: { orderNumber: 'ORD-2001', editHistory },
        restoreFocus: root.querySelector('[aria-label="عملیات بیشتر برای ORD-2001"]'),
      });
    });
  });

  // Issue #79: home's «ثبت آنالیز روزانه جدید» lands here with `?register=true`.
  describe('opened with ?register=true', () => {
    /** Navigates to `url` the way the app does, query parameters bound to inputs. */
    async function openAt(url: string, role: Role = Role.qc_inspector) {
      localStorage.clear();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([{ path: 'boms', component: BomsPage }], withComponentInputBinding()),
          provideJalaliDateAdapter(),
        ],
      });
      const httpMock = TestBed.inject(HttpTestingController);
      TestBed.inject(SessionStore).store(fakeAccessToken());
      const pending = TestBed.inject(CurrentUserStore).load();
      httpMock
        .expectOne({ method: 'GET', url: '/api/users/me' })
        .flush({ id: '1', name: 'Sina Ghadrdan', username: 'sina.q', role });
      await pending;

      const openSpy = stubDialogs(new Map());
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(url, BomsPage);
      return { harness, httpMock, openSpy };
    }

    it('opens the registration form once the standard BOMs it picks from have arrived', async () => {
      const { harness, httpMock, openSpy } = await openAt('/boms?register=true');

      expect(openSpy).not.toHaveBeenCalled();

      flushInitial(httpMock);
      await harness.fixture.whenStable();

      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy).toHaveBeenCalledWith(BomFormDialog, {
        data: { mode: 'create', mis },
      });
    });

    // Otherwise a reload or the back button would open the form a second time.
    it('drops the parameter from the URL, replacing the history entry', async () => {
      const { harness, httpMock } = await openAt('/boms?register=true');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

      flushInitial(httpMock);
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/boms');
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ replaceUrl: true, queryParams: { register: null } }),
      );
    });

    it('opens the form only once, however often the page re-renders', async () => {
      const { harness, httpMock, openSpy } = await openAt('/boms?register=true');
      flushInitial(httpMock);
      await harness.fixture.whenStable();

      tick();
      await harness.fixture.whenStable();

      expect(openSpy).toHaveBeenCalledTimes(1);
    });

    it('previews the daily BOM registered through it, as the page’s own button does', async () => {
      const { harness, httpMock, openSpy } = await openAt('/boms?register=true');
      const formClosed = new Subject<string>();
      openSpy.mockImplementation(
        (component) =>
          ({
            afterClosed: () => (component === BomFormDialog ? formClosed : of(undefined)),
          }) as unknown as MatDialogRef<unknown, unknown>,
      );
      flushInitial(httpMock);
      await harness.fixture.whenStable();

      formClosed.next('new-bom');
      formClosed.complete();
      tick();

      expect(openSpy).toHaveBeenCalledWith(BomPreviewDialog, { data: { id: 'new-bom' } });
      // The list re-reads, as after any registration.
      expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
      await harness.fixture.whenStable();
    });

    it('opens nothing for a Reporter, who may not register, and still drops the parameter', async () => {
      const { harness, httpMock, openSpy } = await openAt('/boms?register=true', Role.reporter);

      httpMock
        .expectOne({ method: 'GET', url: '/api/boms/report/filter-options' })
        .flush(filterOptions);
      expectReportRequest(httpMock).flush({ items: [row1], total: 1 });
      await harness.fixture.whenStable();

      expect(openSpy).not.toHaveBeenCalled();
      expect(TestBed.inject(Router).url).toBe('/boms');
    });

    it('opens nothing without the parameter', async () => {
      const { harness, httpMock, openSpy } = await openAt('/boms');

      flushInitial(httpMock);
      await harness.fixture.whenStable();

      expect(openSpy).not.toHaveBeenCalled();
    });
  });
});
