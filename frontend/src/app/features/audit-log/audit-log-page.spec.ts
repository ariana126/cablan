import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { SessionStore } from '../../core/identity/session-store';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { AuditLogChangesDialog } from './audit-log-changes-dialog';
import { CheckboxFilterDialog } from '../../ui/checkbox-filter-dialog/checkbox-filter-dialog';
import { AuditLogPage } from './audit-log-page';
import { ShiftFilterDialog } from './shift-filter-dialog';

const editedEntry = {
  id: '1',
  occurredAt: '2024-06-21T08:30:00.000Z',
  actorName: 'مصطفی',
  recordType: 'StandardBom',
  recordId: '66666666-6666-6666-6666-666666666666',
  action: 'Edited',
};

const registeredEntry = {
  id: '2',
  occurredAt: '2024-06-22T09:00:00.000Z',
  actorName: 'یاشار',
  recordType: 'Bom',
  recordId: '77777777-7777-7777-7777-777777777777',
  action: 'Registered',
};

function setUp() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });

  const fixture = TestBed.createComponent(AuditLogPage);
  TestBed.inject(ApplicationRef).tick();

  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

function expectListRequest(httpMock: HttpTestingController) {
  return httpMock.expectOne({ method: 'POST', url: '/api/audit-log' });
}

function expectFilterOptionsRequest(httpMock: HttpTestingController) {
  return httpMock.expectOne({ method: 'GET', url: '/api/audit-log/filter-options' });
}

const FILTER_OPTIONS = {
  actors: ['مصطفی', 'یاشار'],
  recordTypes: ['StandardBom', 'Bom'],
  actions: ['Registered', 'Edited'],
};

function flushInitial(
  httpMock: HttpTestingController,
  items: object[] = [editedEntry, registeredEntry],
  total = 2,
): void {
  expectListRequest(httpMock).flush({ items, total });
  expectFilterOptionsRequest(httpMock).flush(FILTER_OPTIONS);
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

/** A filter button is named by its aria-label — «فیلتر کاربر», or with the chosen count appended. */
function filterButton(root: HTMLElement, label: string): HTMLButtonElement | undefined {
  return root.querySelector<HTMLButtonElement>(`button[aria-label^="فیلتر ${label}"]`) ?? undefined;
}

/** Types into the record-id search and lets its pause elapse, as a person would. */
function searchRecordId(root: HTMLElement, text: string): void {
  const input = root.querySelector<HTMLInputElement>('input[type="search"]');
  input!.value = text;
  input!.dispatchEvent(new Event('input'));
  vi.advanceTimersByTime(300);
  tick();
}

describe('AuditLogPage', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('shows a loading indicator before the log arrives', () => {
    const { httpMock, root } = setUp();

    expect(root.querySelector('mat-progress-bar')).not.toBeNull();

    flushInitial(httpMock);
  });

  it('requests the first page with no filter field at all when none are set', () => {
    const { httpMock } = setUp();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20 });

    request.flush({ items: [], total: 0 });
    expectFilterOptionsRequest(httpMock).flush(FILTER_OPTIONS);
  });

  it('renders every row with translated labels and the occurred-at instant as Jalali text', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock);
    await fixture.whenStable();

    expect(root.textContent).toContain('مصطفی');
    expect(root.textContent).toContain('آنالیز استاندارد');
    expect(root.textContent).toContain('66666666…');
    expect(root.textContent).toContain('ویرایش');
    // 2024-06-21T08:30:00Z is 1403/04/01 08:30 in Jalali.
    expect(root.textContent).toContain('۱۴۰۳/۰۴/۰۱ ۰۸:۳۰');
  });

  it("names a daily BOM's review events, older revocations included, in Persian in the action column", async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [
      { ...registeredEntry, id: '3', action: 'Approved' },
      { ...registeredEntry, id: '4', action: 'Rejected' },
      { ...registeredEntry, id: '5', action: 'ReturnedToPending' },
      { ...registeredEntry, id: '6', action: 'ApprovalRevoked' },
    ]);
    await fixture.whenStable();

    const badges = Array.from(root.querySelectorAll('app-status-badge')).map((badge) =>
      badge.textContent?.trim(),
    );
    expect(badges).toEqual(['تایید', 'عدم تایید', 'بازگشت به در انتظار تایید', 'لغو تایید']);
  });

  it("names the System Admin's maintenance deletions and reactivation by what they did", async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [
      { ...registeredEntry, id: '3', recordType: 'MaintenanceExecution', action: 'Deleted' },
      { ...registeredEntry, id: '4', recordType: 'PmPlanItem', action: 'Deleted' },
      { ...registeredEntry, id: '5', recordType: 'Equipment', action: 'Deleted' },
      { ...registeredEntry, id: '6', recordType: 'Equipment', action: 'Reactivated' },
    ]);
    await fixture.whenStable();

    const badges = Array.from(root.querySelectorAll('app-status-badge')).map((badge) =>
      badge.textContent?.trim(),
    );
    expect(badges).toEqual([
      'حذف سابقه انجام',
      'حذف ردیف غیرفعال برنامه',
      'حذف تجهیز',
      'فعال سازی دوباره تجهیز',
    ]);
  });

  it('names a product folder and a move, with an icon like any other entry (product tree)', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [
      { ...registeredEntry, id: '7', recordType: 'ProductFolder', action: 'Moved' },
    ]);
    await fixture.whenStable();

    const row = root.querySelector('tr[mat-row]');
    expect(row?.textContent).toContain('پوشه محصولات');
    const badge = row?.querySelector('app-status-badge');
    expect(badge?.textContent?.trim()).toBe('انتقال');
    // A move changes where a record sits, like an edit: the edit's pencil.
    expect(badge?.querySelector('.status-badge--update')).not.toBeNull();
  });

  it('names a classified product, with the icon of an edit', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [
      { ...registeredEntry, id: '8', recordType: 'Product', action: 'Classified' },
    ]);
    await fixture.whenStable();

    const badge = root.querySelector('tr[mat-row] app-status-badge');
    expect(badge?.textContent?.trim()).toBe('طبقه‌بندی محصول');
    expect(badge?.querySelector('.status-badge--update')).not.toBeNull();
  });

  it('shows exactly the six business columns plus the actions column, in order', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock);
    await fixture.whenStable();

    const headers = Array.from(root.querySelectorAll('th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual([
      'کاربر',
      'تاریخ و زمان',
      'شیفت',
      'نوع رکورد',
      'شناسه رکورد',
      'نوع رویداد',
      'عملیات',
    ]);
  });

  it('shows an empty-state message when nothing matches', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [], 0);
    await fixture.whenStable();

    expect(root.textContent).toContain('هیچ رویدادی یافت نشد');
  });

  it('shows a generic error and a retry button when the log fails to load', async () => {
    const { fixture, httpMock, root } = setUp();

    expectListRequest(httpMock).flush(
      { title: 'Internal Server Error' },
      { status: 500, statusText: 'Server Error' },
    );
    expectFilterOptionsRequest(httpMock).flush(FILTER_OPTIONS);
    await fixture.whenStable();

    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('بارگذاری نشد');
    expect(root.querySelector('table')).toBeNull();

    findButton(root, 'تلاش دوباره')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [], total: 0 });
  });

  it('shows an access-denied message and hides the filter form and table on a 403', async () => {
    const { fixture, httpMock, root } = setUp();

    expectListRequest(httpMock).flush(
      { type: 'about:blank', title: 'Forbidden' },
      { status: 403, statusText: 'Forbidden' },
    );
    expectFilterOptionsRequest(httpMock).flush(
      { title: 'Forbidden' },
      { status: 403, statusText: 'Forbidden' },
    );
    await fixture.whenStable();

    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('دسترسی لازم');
    expect(root.querySelector('table')).toBeNull();
    expect(root.querySelector('form')).toBeNull();
    expect(filterButton(root, 'کاربر')).toBeUndefined();
  });

  it('requests a later page with the paginator-chosen page size', async () => {
    const { fixture, httpMock, root } = setUp();

    flushInitial(httpMock, [editedEntry], 87);
    await fixture.whenStable();

    const nextPageButton = root.querySelector<HTMLButtonElement>(
      'button.mat-mdc-paginator-navigation-next',
    );
    nextPageButton?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 2, pageSize: 20 });

    request.flush({ items: [], total: 87 });
  });

  it('searches the record id once typing pauses, resetting to the first page', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.useFakeTimers();

    const input = root.querySelector<HTMLInputElement>('input[type="search"]');
    input!.value = '66666666';
    input!.dispatchEvent(new Event('input'));
    tick();
    httpMock.expectNone({ method: 'POST', url: '/api/audit-log' });

    vi.advanceTimersByTime(300);
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { recordId: '66666666' },
    });
    request.flush({ items: [editedEntry], total: 1 });
  });

  it('applies a picked date range under filters, resetting to the first page', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    // The fields take no typing; «اکنون» is the picker the page itself can press without a calendar.
    const before = Date.now();
    root
      .querySelector<HTMLButtonElement>('button[aria-label="اکنون برای آغاز بازه رویداد"]')
      ?.click();
    await fixture.whenStable();

    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    tick();

    const request = expectListRequest(httpMock);
    const body = request.request.body as {
      page: number;
      pageSize: number;
      filters: Record<string, string>;
    };
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(20);
    expect(Object.keys(body.filters)).toEqual(['from']);
    const from = new Date(body.filters['from']).getTime();
    expect(from).toBeGreaterThanOrEqual(before);
    expect(from).toBeLessThanOrEqual(Date.now());

    request.flush({ items: [editedEntry], total: 1 });
  });

  function stubDialogResult(result: unknown) {
    const dialog = TestBed.inject(MatDialog);
    return vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);
  }

  it('offers the backend filter options, labelled in Persian, in the record-type dialog', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogResult(undefined);
    filterButton(root, 'نوع رکورد')?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(CheckboxFilterDialog, {
      data: {
        fieldLabel: 'نوع رکورد',
        options: [
          { value: 'StandardBom', label: 'آنالیز استاندارد' },
          { value: 'Bom', label: 'آنالیز روزانه' },
        ],
        selectedValues: undefined,
      },
    });
  });

  it('offers the actors as they are named in the log', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const openSpy = stubDialogResult(undefined);
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));

    const data = openSpy.mock.calls[0][1]?.data as { options: unknown };
    expect(data.options).toEqual([
      { value: 'مصطفی', label: 'مصطفی' },
      { value: 'یاشار', label: 'یاشار' },
    ]);
  });

  it('sends the selected actions under filters.actions and returns to the first page', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult({ selected: ['Edited'] });
    filterButton(root, 'نوع رویداد')?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { actions: ['Edited'] },
    });
    request.flush({ items: [editedEntry], total: 1 });
  });

  it('sends an empty list when the dialog applies with nothing checked', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult({ selected: [] });
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20, filters: { actors: [] } });
    request.flush({ items: [], total: 0 });
  });

  it('keeps a list filter when the record id is searched afterwards', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.useFakeTimers();

    stubDialogResult({ selected: ['مصطفی'] });
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [editedEntry], total: 1 });
    tick();

    searchRecordId(root, 'r-1');

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { actors: ['مصطفی'], recordId: 'r-1' },
    });
    request.flush({ items: [], total: 0 });
  });

  it('shows the chosen list filters as removable chips', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult({ selected: ['Edited'] });
    filterButton(root, 'نوع رویداد')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [editedEntry], total: 1 });
    await fixture.whenStable();

    const chips = root.querySelector('[aria-label="فیلترهای فعال"]');
    expect(chips?.textContent).toContain('نوع رویداد');
    expect(chips?.textContent).toContain('ویرایش');

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف فیلتر نوع رویداد: ویرایش"]')
      ?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20 });
    request.flush({ items: [editedEntry, registeredEntry], total: 2 });
  });

  it('shows each chosen value as its own chip, and removing one keeps the others', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult({ selected: ['Registered', 'Edited'] });
    filterButton(root, 'نوع رویداد')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [editedEntry, registeredEntry], total: 2 });
    await fixture.whenStable();

    expect(removeFilterLabels(root)).toEqual([
      'حذف فیلتر نوع رویداد: ثبت',
      'حذف فیلتر نوع رویداد: ویرایش',
    ]);

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف فیلتر نوع رویداد: ثبت"]')
      ?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({
      page: 1,
      pageSize: 20,
      filters: { actions: ['Edited'] },
    });
    request.flush({ items: [editedEntry], total: 1 });
    await fixture.whenStable();
    expect(removeFilterLabels(root)).toEqual(['حذف فیلتر نوع رویداد: ویرایش']);
  });

  it('shows a list filter with nothing chosen as one removable «هیچ‌کدام» chip', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult({ selected: [] });
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [], total: 0 });
    await fixture.whenStable();

    expect(removeFilterLabels(root)).toEqual(['حذف فیلتر کاربر: هیچ‌کدام']);

    root
      .querySelector<HTMLButtonElement>('[aria-label="حذف فیلتر کاربر: هیچ‌کدام"]')
      ?.dispatchEvent(new Event('click'));
    tick();
    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20 });
    request.flush({ items: [editedEntry, registeredEntry], total: 2 });
  });

  describe('the shift', () => {
    const NIGHT = { date: '1405/10/16', name: 'شب' };
    const NIGHT_CHIP = 'حذف فیلتر شیفت: شب ۱۴۰۵/۱۰/۱۶';

    /** Opens the shift dialog, which answers with `result` at once. */
    function chooseShift(root: HTMLElement, result: unknown) {
      const openSpy = stubDialogResult(result);
      filterButton(root, 'شیفت')?.click();
      tick();
      return openSpy;
    }

    function bodyOfNextList(httpMock: HttpTestingController): unknown {
      const request = expectListRequest(httpMock);
      request.flush({ items: [editedEntry], total: 87 });
      return request.request.body;
    }

    it('shows each entry’s shift, and «بدون شیفت» where no program covers it', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock, [
        { ...editedEntry, shift: NIGHT },
        { ...registeredEntry, shift: null },
      ]);
      await fixture.whenStable();

      const shifts = [...root.querySelectorAll('td.mat-column-shift')].map((cell) =>
        cell.textContent?.trim(),
      );
      expect(shifts).toEqual(['شب ۱۴۰۵/۱۰/۱۶', 'بدون شیفت']);
    });

    it('is filtered together with the other filters, from the first page', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock, [editedEntry], 87);
      await fixture.whenStable();
      stubDialogResult({ selected: ['مصطفی'] });
      filterButton(root, 'کاربر')?.click();
      tick();
      bodyOfNextList(httpMock);
      await fixture.whenStable();
      root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
      tick();
      expect(bodyOfNextList(httpMock)).toMatchObject({ page: 2 });
      await fixture.whenStable();

      const openSpy = chooseShift(root, NIGHT);

      expect(openSpy).toHaveBeenCalledWith(ShiftFilterDialog, { data: { shift: undefined } });
      expect(bodyOfNextList(httpMock)).toEqual({
        page: 1,
        pageSize: 20,
        filters: { actors: ['مصطفی'], shift: NIGHT },
      });
    });

    it('has a chip that lifts its filter alone, back to the first page', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock);
      await fixture.whenStable();
      stubDialogResult({ selected: ['مصطفی'] });
      filterButton(root, 'کاربر')?.click();
      tick();
      bodyOfNextList(httpMock);
      chooseShift(root, NIGHT);
      bodyOfNextList(httpMock);
      await fixture.whenStable();
      expect(removeFilterLabels(root)).toEqual(['حذف فیلتر کاربر: مصطفی', NIGHT_CHIP]);
      root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
      tick();
      bodyOfNextList(httpMock);
      await fixture.whenStable();

      root.querySelector<HTMLButtonElement>(`[aria-label="${NIGHT_CHIP}"]`)?.click();
      tick();

      expect(bodyOfNextList(httpMock)).toEqual({
        page: 1,
        pageSize: 20,
        filters: { actors: ['مصطفی'] },
      });
      await fixture.whenStable();
      expect(removeFilterLabels(root)).toEqual(['حذف فیلتر کاربر: مصطفی']);
    });

    it('reopens on the filter in use, and a cancel keeps it', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock);
      await fixture.whenStable();
      chooseShift(root, NIGHT);
      bodyOfNextList(httpMock);
      await fixture.whenStable();

      const openSpy = chooseShift(root, undefined);

      expect(openSpy).toHaveBeenLastCalledWith(ShiftFilterDialog, { data: { shift: NIGHT } });
      httpMock.expectNone({ method: 'POST', url: '/api/audit-log' });
      expect(removeFilterLabels(root)).toEqual([NIGHT_CHIP]);
    });

    it('is cleared with every other filter, also from an empty list', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock);
      await fixture.whenStable();
      chooseShift(root, NIGHT);
      expectListRequest(httpMock).flush({ items: [], total: 0 });
      await fixture.whenStable();

      const clearButtons = [...root.querySelectorAll('app-empty-state button')];
      expect(clearButtons.map((button) => button.textContent?.trim())).toEqual([
        'پاک کردن فیلترها',
      ]);
      (clearButtons[0] as HTMLButtonElement).click();
      tick();

      expect(bodyOfNextList(httpMock)).toEqual({ page: 1, pageSize: 20 });
      await fixture.whenStable();
      expect(removeFilterLabels(root)).toEqual([]);
    });
  });

  it('ignores a cancelled filter dialog', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    stubDialogResult(undefined);
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));
    tick();

    httpMock.expectNone({ method: 'POST', url: '/api/audit-log' });
  });

  it('clears every filter field and reloads the unfiltered first page', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();
    vi.useFakeTimers();

    stubDialogResult({ selected: ['مصطفی'] });
    filterButton(root, 'کاربر')?.dispatchEvent(new Event('click'));
    tick();
    expectListRequest(httpMock).flush({ items: [editedEntry], total: 1 });
    tick();

    searchRecordId(root, 'r-1');
    expectListRequest(httpMock).flush({ items: [editedEntry], total: 1 });
    tick();

    findButton(root, 'پاک کردن فیلترها')?.dispatchEvent(new Event('click'));
    tick();

    const request = expectListRequest(httpMock);
    expect(request.request.body).toEqual({ page: 1, pageSize: 20 });
    request.flush({ items: [editedEntry, registeredEntry], total: 2 });
    tick();

    expect(root.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
  });

  it('opens the changes dialog for an Edited row', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    root
      .querySelector<HTMLButtonElement>(
        '[aria-label="جزئیات تغییرات 66666666-6666-6666-6666-666666666666"]',
      )
      ?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(AuditLogChangesDialog, {
      data: {
        id: '1',
        actorName: 'مصطفی',
        recordType: 'StandardBom',
        recordId: '66666666-6666-6666-6666-666666666666',
        recordTypeLabel: 'آنالیز استاندارد',
        action: 'Edited',
        occurredAt: '2024-06-21T08:30:00.000Z',
        canRevert: false,
      },
    });
  });

  describe('a bulk material import', () => {
    const importEntry = {
      id: '9',
      occurredAt: '2026-10-29T09:00:00.000Z',
      actorName: 'مصطفی',
      recordType: 'MaterialImport',
      recordId: 'import-1',
      action: 'Imported',
    };

    /** The page as the System Admin, the one role that reaches it — resolved before it renders. */
    async function setUpAsSystemAdmin() {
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
        .flush({ id: '1', name: 'Yashar', username: 'yashar', role: Role.system_admin });
      await pending;

      const fixture = TestBed.createComponent(AuditLogPage);
      tick();
      return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
    }

    it('names the record type and the action in Persian', async () => {
      const { fixture, httpMock, root } = setUp();
      flushInitial(httpMock, [importEntry], 1);
      await fixture.whenStable();

      expect(root.textContent).toContain('بارگذاری گروهی');
    });

    it('lets the System Admin revert it from its details', async () => {
      const { fixture, httpMock, root } = await setUpAsSystemAdmin();
      flushInitial(httpMock, [importEntry], 1);
      await fixture.whenStable();
      const openSpy = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

      root
        .querySelector<HTMLButtonElement>('[aria-label="جزئیات تغییرات import-1"]')
        ?.dispatchEvent(new Event('click'));

      expect(openSpy).toHaveBeenCalledWith(
        AuditLogChangesDialog,
        expect.objectContaining({
          data: expect.objectContaining({
            recordType: 'MaterialImport',
            recordId: 'import-1',
            recordTypeLabel: 'بارگذاری گروهی',
            action: 'Imported',
            canRevert: true,
          }),
        }),
      );
    });

    it('re-reads the log and its filter options once the import has been reverted', async () => {
      const { fixture, httpMock, root } = await setUpAsSystemAdmin();
      flushInitial(httpMock, [importEntry], 1);
      await fixture.whenStable();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(true),
      } as MatDialogRef<unknown, boolean>);

      root
        .querySelector<HTMLButtonElement>('[aria-label="جزئیات تغییرات import-1"]')
        ?.dispatchEvent(new Event('click'));
      tick();

      expectListRequest(httpMock).flush({ items: [importEntry], total: 1 });
      expectFilterOptionsRequest(httpMock).flush(FILTER_OPTIONS);
    });
  });

  it('opens the changes dialog for a Registered row too, naming its action', async () => {
    const { fixture, httpMock, root } = setUp();
    flushInitial(httpMock);
    await fixture.whenStable();

    const dialog = TestBed.inject(MatDialog);
    const openSpy = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown, unknown>);

    root
      .querySelector<HTMLButtonElement>(
        '[aria-label="جزئیات تغییرات 77777777-7777-7777-7777-777777777777"]',
      )
      ?.dispatchEvent(new Event('click'));

    expect(openSpy).toHaveBeenCalledWith(
      AuditLogChangesDialog,
      expect.objectContaining({ data: expect.objectContaining({ action: 'Registered' }) }),
    );
  });
});
