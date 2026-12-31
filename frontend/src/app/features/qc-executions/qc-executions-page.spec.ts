import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { AppQcDashboard } from '../../core/qc/qc-executions-gateway';
import { AppTimeFilter, timeFilterChipLabel } from '../../ui/time-filter-dialog/time-filter';
import {
  TimeFilterDialog,
  TimeFilterDialogData,
} from '../../ui/time-filter-dialog/time-filter-dialog';
import { QcEquipmentDetailsDialog } from './qc-equipment-details-dialog';
import { QcExecutionDetailsDialog } from './qc-execution-details-dialog';
import { QcExecutionHistory } from './qc-execution-history';
import { QcExecutionsPage } from './qc-executions-page';
import { QcInspectorDetailsDialog } from './qc-inspector-details-dialog';
import { QcVisitDetailsDialog } from './qc-visit-details-dialog';
import { EXECUTION } from './testing/qc-execution';
import { DASHBOARD, EXTRUDER, LATER_VISIT } from './testing/qc-dashboard';

const OPTIONS = {
  equipment: [
    { id: 'e1', name: 'اکسترودر 1', retired: false },
    { id: 'e2', name: 'بریدر 1', retired: false },
  ],
  activities: [{ id: 'q1', name: 'بازرسی ابعادی' }],
  performers: [{ id: 'u1', name: 'نیکروش' }],
};

const isDashboard = { method: 'POST', url: '/api/qc-executions/dashboard' };
const isHistory = { method: 'POST', url: '/api/qc-executions/search' };

/** The last 24 hours, the server's answer where no shift program covers now. */
const LAST_24_HOURS: AppQcDashboard = {
  ...DASHBOARD,
  preset: null,
  shifts: null,
  endsNow: true,
};

const TWO_MORNINGS: AppTimeFilter = {
  kind: 'shifts',
  shifts: [
    { date: '1405/07/01', name: 'صبح' },
    { date: '1405/07/02', name: 'صبح' },
  ],
};
const TWO_MORNINGS_LABEL = 'بازه زمانی: صبح ۱۴۰۵/۰۷/۰۱، صبح ۱۴۰۵/۰۷/۰۲';
const SEPARATE_NOTICE = 'فاصلهٔ بین شیفت‌های جدا از هم حساب نشده است.';

async function loaded(role: Role = Role.management, answer: AppQcDashboard = DASHBOARD) {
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
  const fixture = TestBed.createComponent(QcExecutionsPage);
  TestBed.inject(ApplicationRef).tick();
  httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush(OPTIONS);
  const first = httpMock.expectOne(isDashboard);
  const firstBody = first.request.body as unknown;
  first.flush(answer);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, httpMock, root, firstBody };
}

const settle = async (fixture: { whenStable(): Promise<unknown> }) => {
  TestBed.inject(ApplicationRef).tick();
  await fixture.whenStable();
};

const fieldLabelled = (root: HTMLElement, label: string) =>
  Array.from(root.querySelectorAll('mat-form-field')).find(
    (candidate) => candidate.querySelector('mat-label')?.textContent?.trim() === label,
  );

async function choose(
  fixture: { whenStable(): Promise<unknown> },
  root: HTMLElement,
  label: string,
  option: string,
) {
  fieldLabelled(root, label)?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
  await fixture.whenStable();
  Array.from(document.body.querySelectorAll<HTMLElement>('mat-option'))
    .find((candidate) => candidate.textContent?.trim() === option)
    ?.click();
  // The pick starts a request, which holds stability until the test flushes it.
  TestBed.inject(ApplicationRef).tick();
}

const buttonNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) =>
      (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name ||
      button.textContent?.trim() === name,
  );

const tabNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll<HTMLElement>('[role="tab"]')).find(
    (tab) => tab.textContent?.trim() === name,
  );

/** The rows of the table whose header row holds `header`, each as its cells' text. */
function tableRows(root: HTMLElement, header: string): string[][] {
  const table = Array.from(root.querySelectorAll('table')).find((candidate) =>
    Array.from(candidate.querySelectorAll('th')).some(
      (cell) => cell.textContent?.trim() === header,
    ),
  );
  return Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
    Array.from(row.querySelectorAll('td')).map((cell) =>
      (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
    ),
  );
}

const spyOnDialogs = (result?: unknown) =>
  vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);

const timeButton = (root: HTMLElement) =>
  root.querySelector<HTMLButtonElement>('button[aria-label^="فیلتر بازه زمانی"]');

/** Opens «بازه زمانی»'s dialog, which answers with `result` at once. */
function chooseTime(root: HTMLElement, result: unknown): TimeFilterDialogData {
  const open = spyOnDialogs(result);
  timeButton(root)?.click();
  TestBed.inject(ApplicationRef).tick();
  expect(open).toHaveBeenLastCalledWith(TimeFilterDialog, expect.anything());
  return open.mock.lastCall?.[1]?.data as TimeFilterDialogData;
}

const rangeLine = (root: HTMLElement) =>
  root.querySelector('.qc-dashboard__range')?.textContent?.trim();

const statuses = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[role="status"]')).map((status) => status.textContent?.trim());

describe('QcExecutionsPage — the inspection monitoring dashboard', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is headed «پایش بازرسی حین تولید», and leaves the time it opens on to the server', async () => {
    const { root, firstBody } = await loaded();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('پایش بازرسی حین تولید');
    expect(firstBody).toEqual({});
    expect(rangeLine(root)).toBe('بازه زمانی: روز قبلی');
    expect(timeButton(root)?.getAttribute('aria-label')).toBe(
      'فیلتر بازه زمانی، ۲ مقدار انتخاب شده',
    );
  });

  it('states the last 24 hours by their bounds, where no shift program covers now', async () => {
    const { root } = await loaded(Role.management, LAST_24_HOURS);

    expect(rangeLine(root)).toBe(
      'بازه اعمال‌شده: ۱۴۰۵/۰۷/۰۱ ۰۰:۰۰ تا ۱۴۰۵/۰۷/۰۱ ۲۳:۵۹ (به وقت تهران)',
    );
    expect(timeButton(root)?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
    expect(chooseTime(root, undefined).current).toBeUndefined();
  });

  it('has no range band of its own', async () => {
    const { root } = await loaded();

    expect(fieldLabelled(root, 'بازه زمانی')).toBeUndefined();
    expect(fieldLabelled(root, 'از تاریخ')).toBeUndefined();
    expect(buttonNamed(root, 'اعمال بازه')).toBeUndefined();
    expect(root.textContent).not.toContain('بازه دلخواه');
  });

  it('shows the four summary figures', async () => {
    const { root } = await loaded();

    const tiles = Array.from(root.querySelectorAll('app-stat-tile')).map((tile) => [
      tile.querySelector('.stat-tile__label')?.textContent?.trim(),
      tile.querySelector('.stat-tile__value')?.textContent?.trim(),
    ]);
    expect(tiles).toEqual([
      ['تجهیزات دارای ثبت بازرسی', '۱'],
      ['مراجعات ثبت‌شده', '۲'],
      ['فعالیت‌های QC ثبت‌شده', '۳'],
      ['بازرسین دارای فعالیت', '۱'],
    ]);
  });

  it('opens on «پایش تجهیزات», listing equipment without a visit neutrally', async () => {
    const { root } = await loaded();

    expect(
      Array.from(root.querySelectorAll('[role="tab"]')).map((tab) => [
        tab.textContent?.trim(),
        tab.getAttribute('aria-selected'),
      ]),
    ).toEqual([
      ['پایش تجهیزات', 'true'],
      ['پایش بازرسین', 'false'],
      ['آخرین بازدیدها و سوابق', 'false'],
      ['ایرادهای گزارش‌شده', 'false'],
    ]);
    const [extruder, braider] = tableRows(root, 'تجهیز');
    expect(extruder.slice(0, 7)).toEqual([
      'اکسترودر 1',
      '۲',
      '۳',
      '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰ ۳ ساعت و ۲۰ دقیقه پیش از پایان بازه',
      '۲ ساعت',
      '۲ ساعت',
      'نیکروش',
    ]);
    expect(braider.slice(0, 7)).toEqual([
      'بریدر 1',
      '۰',
      '۰',
      'بدون ثبت در این بازه',
      'قابل محاسبه نیست',
      'قابل محاسبه نیست',
      '—',
    ]);
  });

  it('opens an equipment’s details with its own visits', async () => {
    const { fixture, root } = await loaded();
    const open = spyOnDialogs();

    buttonNamed(root, 'جزئیات اکسترودر 1')?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(QcEquipmentDetailsDialog, {
      panelClass: 'dialog--wide',
      data: {
        equipment: EXTRUDER,
        visits: DASHBOARD.visits,
        endsNow: false,
      },
    });
  });

  describe('the time filter', () => {
    it('opens its dialog on what the server chose, with the shift calendar to read', async () => {
      const { root, httpMock } = await loaded();

      const data = chooseTime(root, undefined);

      expect(data.current).toEqual({
        kind: 'shifts',
        shifts: DASHBOARD.shifts,
        preset: 'previous-day',
      });
      expect(data.bothBounds).toBe(true);
      httpMock.expectNone(isDashboard);
      data.loadDays('2026-09-23', '2026-09-24').subscribe();
      httpMock.expectOne('/api/shift-calendar/days?from=2026-09-23&to=2026-09-24').flush([]);
      data.loadPreset('previous').subscribe();
      httpMock.expectOne('/api/shift-calendar/recent-shifts?preset=previous').flush([]);
    });

    it('asks for the shifts chosen, and names them', async () => {
      const { fixture, root, httpMock } = await loaded();

      chooseTime(root, TWO_MORNINGS);

      const request = httpMock.expectOne(isDashboard);
      expect(request.request.body).toEqual({ shifts: TWO_MORNINGS.shifts });
      // Until the answer comes, the line is of the one still on screen.
      expect(rangeLine(root)).toBe('بازه زمانی: روز قبلی');
      request.flush({ ...DASHBOARD, preset: null, shifts: TWO_MORNINGS.shifts });
      await fixture.whenStable();
      expect(rangeLine(root)).toBe(TWO_MORNINGS_LABEL);
      expect(chooseTime(root, '').current).toEqual(TWO_MORNINGS);
      httpMock.expectNone(isDashboard);
    });

    it('keeps the name of a preset chosen in the dialog, whose shifts are what it asks for', async () => {
      const { fixture, root, httpMock } = await loaded();

      chooseTime(root, { ...TWO_MORNINGS, preset: 'previous-week' });

      const request = httpMock.expectOne(isDashboard);
      expect(request.request.body).toEqual({ shifts: TWO_MORNINGS.shifts });
      request.flush({ ...DASHBOARD, preset: null, shifts: TWO_MORNINGS.shifts });
      await fixture.whenStable();
      expect(rangeLine(root)).toBe('بازه زمانی: هفته قبلی');
    });

    it('asks for a free range by its bounds, and states it', async () => {
      const { fixture, root, httpMock } = await loaded();
      const range: AppTimeFilter = {
        kind: 'range',
        from: '2026-09-22T20:30:00.000Z',
        to: '2026-09-23T20:29:00.000Z',
      };

      chooseTime(root, range);

      const request = httpMock.expectOne(isDashboard);
      expect(request.request.body).toEqual({ from: range.from, to: '2026-09-23T20:29:59.999Z' });
      request.flush({ ...DASHBOARD, preset: null, shifts: null });
      await fixture.whenStable();
      expect(rangeLine(root)).toBe(timeFilterChipLabel(range));
      expect(timeButton(root)?.getAttribute('aria-label')).toBe(
        'فیلتر بازه زمانی، ۱ مقدار انتخاب شده',
      );
    });

    it('answers the second choice alone when it comes while the first is being read', async () => {
      const { fixture, root, httpMock } = await loaded();
      chooseTime(root, { ...TWO_MORNINGS, preset: 'previous-week' });
      const first = httpMock.expectOne(isDashboard);

      chooseTime(root, TWO_MORNINGS);

      expect(first.cancelled).toBe(true);
      httpMock.expectOne(isDashboard).flush({
        ...DASHBOARD,
        preset: null,
        shifts: TWO_MORNINGS.shifts,
        summary: { ...DASHBOARD.summary, visitCount: 7 },
      });
      await fixture.whenStable();
      expect(rangeLine(root)).toBe(TWO_MORNINGS_LABEL);
      expect(
        Array.from(root.querySelectorAll('.stat-tile__value')).map((value) =>
          value.textContent?.trim(),
        ),
      ).toContain('۷');
    });

    it('drops a cleared choice at once, even when the read after it fails', async () => {
      const { fixture, root, httpMock } = await loaded();
      chooseTime(root, TWO_MORNINGS);
      httpMock.expectOne(isDashboard).flush({
        ...DASHBOARD,
        preset: null,
        shifts: TWO_MORNINGS.shifts,
      });
      await fixture.whenStable();
      const nothingChosen = () => {
        expect(timeButton(root)?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
        expect(chooseTime(root, undefined).current).toBeUndefined();
      };

      buttonNamed(root, 'پاک کردن فیلترها')?.click();
      TestBed.inject(ApplicationRef).tick();
      nothingChosen();

      httpMock.expectOne(isDashboard).flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      nothingChosen();
      // The figures still on screen are of the choice, and so is the line over them.
      expect(rangeLine(root)).toBe(TWO_MORNINGS_LABEL);
    });

    it('says that the time between separate shifts isn’t counted, only when they are', async () => {
      const { fixture, root, httpMock } = await loaded();
      expect(root.textContent).not.toContain(SEPARATE_NOTICE);

      chooseTime(root, TWO_MORNINGS);
      httpMock.expectOne(isDashboard).flush({ ...DASHBOARD, separateShifts: true });
      await fixture.whenStable();

      expect(statuses(root)).toContain(SEPARATE_NOTICE);
    });
  });

  it('asks again with each filter, and clears them all, the time too', async () => {
    const { fixture, root, httpMock } = await loaded();

    await choose(fixture, root, 'تجهیز', 'اکسترودر 1');
    let request = httpMock.expectOne(isDashboard);
    expect(request.request.body).toEqual({ equipmentId: 'e1' });
    request.flush(DASHBOARD);
    await fixture.whenStable();

    await choose(fixture, root, 'بازرس', 'نیکروش');
    request = httpMock.expectOne(isDashboard);
    expect(request.request.body).toEqual({ equipmentId: 'e1', performedById: 'u1' });
    request.flush(DASHBOARD);
    await fixture.whenStable();

    chooseTime(root, TWO_MORNINGS);
    request = httpMock.expectOne(isDashboard);
    expect(request.request.body).toEqual({
      shifts: TWO_MORNINGS.shifts,
      equipmentId: 'e1',
      performedById: 'u1',
    });
    request.flush({ ...DASHBOARD, preset: null, shifts: TWO_MORNINGS.shifts });
    await fixture.whenStable();

    await choose(fixture, root, 'فعالیت QC', 'بازرسی ابعادی');
    request = httpMock.expectOne(isDashboard);
    expect(request.request.body).toMatchObject({ activityId: 'q1' });
    request.flush(DASHBOARD);
    await fixture.whenStable();

    buttonNamed(root, 'پاک کردن فیلترها')?.click();
    TestBed.inject(ApplicationRef).tick();
    request = httpMock.expectOne(isDashboard);
    expect(request.request.body).toEqual({});
    request.flush(DASHBOARD);
    await fixture.whenStable();
    expect(rangeLine(root)).toBe('بازه زمانی: روز قبلی');
  });

  it('filters by tracking number once typing pauses', async () => {
    const { fixture, root, httpMock } = await loaded();
    const input = fieldLabelled(root, 'شماره ردیابی')?.querySelector('input') as HTMLInputElement;

    input.value = 'TR-1';
    input.dispatchEvent(new Event('input'));
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectNone(isDashboard);

    const request: TestRequest = await vi.waitFor(() => {
      TestBed.inject(ApplicationRef).tick();
      return httpMock.expectOne(isDashboard);
    });
    expect(request.request.body).toEqual({ trackingNumber: 'TR-1' });
    request.flush(DASHBOARD);
    await fixture.whenStable();
  });

  it('words the time since the last visit for the answer shown, not the one still loading', async () => {
    const { fixture, root, httpMock } = await loaded();
    const sinceLastVisit = () => tableRows(root, 'تجهیز')[0][3];

    chooseTime(root, TWO_MORNINGS);
    const request = httpMock.expectOne(isDashboard);
    expect(sinceLastVisit()).toBe('۱۴۰۵/۰۷/۰۱ ۱۰:۳۰ ۳ ساعت و ۲۰ دقیقه پیش از پایان بازه');

    request.flush({ ...DASHBOARD, endsNow: true });
    await fixture.whenStable();

    expect(sinceLastVisit()).toBe('۱۴۰۵/۰۷/۰۱ ۱۰:۳۰ ۳ ساعت و ۲۰ دقیقه پیش');
  });

  it('lists the inspectors and places each one’s visits on a timeline, each mark named', async () => {
    const { fixture, root } = await loaded();

    tabNamed(root, 'پایش بازرسین')?.click();
    await settle(fixture);

    expect(tableRows(root, 'بازرس')[0].slice(0, 6)).toEqual([
      'نیکروش',
      '۱',
      '۲',
      '۳',
      '۱۴۰۵/۰۷/۰۱ ۰۸:۳۰',
      '۱۴۰۵/۰۷/۰۱ ۱۰:۳۰',
    ]);
    expect(
      Array.from(root.querySelectorAll('.visit-distribution__mark')).map((mark) =>
        mark.getAttribute('aria-label'),
      ),
    ).toEqual(['نیکروش، اکسترودر 1، ۱۴۰۵/۰۷/۰۱ ۱۰:۳۰', 'نیکروش، اکسترودر 1، ۱۴۰۵/۰۷/۰۱ ۰۸:۳۰']);
  });

  it('opens an inspector’s details, and a visit from its mark', async () => {
    const { fixture, root } = await loaded();
    tabNamed(root, 'پایش بازرسین')?.click();
    await settle(fixture);
    const open = spyOnDialogs();

    buttonNamed(root, 'جزئیات نیکروش')?.click();
    root.querySelector<HTMLButtonElement>('.visit-distribution__mark')?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(QcInspectorDetailsDialog, {
      panelClass: 'dialog--wide',
      data: { inspector: DASHBOARD.inspectors[0], visits: DASHBOARD.visits },
    });
    expect(open).toHaveBeenCalledWith(QcVisitDetailsDialog, { data: { visit: LATER_VISIT } });
  });

  it('lists the visits newest first and opens one in full', async () => {
    const { fixture, root } = await loaded();
    tabNamed(root, 'آخرین بازدیدها و سوابق')?.click();
    await settle(fixture);
    const open = spyOnDialogs();

    expect(tableRows(root, 'زمان بازدید').map((row) => row.slice(0, 5))).toEqual([
      ['۱۴۰۵/۰۷/۰۱ ۱۰:۳۰', 'اکسترودر 1', 'نیکروش', 'TR-102', '۲'],
      ['۱۴۰۵/۰۷/۰۱ ۰۸:۳۰', 'اکسترودر 1', 'نیکروش', 'TR-101', '۱'],
    ]);
    buttonNamed(root, 'جزئیات بازدید اکسترودر 1 ۱۴۰۵/۰۷/۰۱ ۱۰:۳۰')?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(QcVisitDetailsDialog, { data: { visit: LATER_VISIT } });
  });

  // A visit's time titles each card, so `styles/_stacked-table.scss` shows «زمان بازدید» beside it.
  it('labels the visits’ card titles on a phone', async () => {
    const { fixture, root } = await loaded();
    tabNamed(root, 'آخرین بازدیدها و سوابق')?.click();
    await settle(fixture);

    expect(root.querySelector('table[aria-label="آخرین بازدیدها"]')?.classList).toContain(
      'table--labelled-title',
    );
  });

  it('lists the answer’s reported issues on «ایرادهای گزارش‌شده»', async () => {
    const { fixture, root } = await loaded();

    tabNamed(root, 'ایرادهای گزارش‌شده')?.click();
    await settle(fixture);

    expect(tableRows(root, 'توضیحات').map((row) => [row[1], row[4], row[5]])).toEqual([
      ['کنترل چاپ', 'TR-102', 'چاپ کمرنگ'],
      ['بازرسی ابعادی', 'TR-101', 'خراش جزئی'],
    ]);
  });

  it.each([
    [Role.system_admin, true],
    [Role.management, false],
  ])('keeps the per-record history, offering %s the deletion: %s', async (role, canDelete) => {
    const { fixture, root, httpMock } = await loaded(role);
    tabNamed(root, 'آخرین بازدیدها و سوابق')?.click();
    await settle(fixture);

    buttonNamed(root, 'سوابق فعالیت‌ها')?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush(OPTIONS);
    httpMock.expectOne(isHistory).flush({ executions: [EXECUTION], counts: [] });
    await fixture.whenStable();
    const open = spyOnDialogs();

    Array.from(root.querySelectorAll('button'))
      .find((button) => button.getAttribute('aria-label')?.startsWith('جزئیات بازرسی ابعادی'))
      ?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(QcExecutionDetailsDialog, {
      data: { execution: EXECUTION, canDelete },
    });
  });

  it('reads the dashboard again after a record is deleted from the history', async () => {
    const { fixture, root, httpMock } = await loaded(Role.system_admin);
    tabNamed(root, 'آخرین بازدیدها و سوابق')?.click();
    await settle(fixture);
    buttonNamed(root, 'سوابق فعالیت‌ها')?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush(OPTIONS);
    httpMock.expectOne(isHistory).flush({ executions: [EXECUTION], counts: [] });
    await fixture.whenStable();

    const history = fixture.debugElement.query(By.directive(QcExecutionHistory))
      .componentInstance as QcExecutionHistory;
    history.changed.emit();
    TestBed.inject(ApplicationRef).tick();

    httpMock.expectOne(isDashboard).flush(DASHBOARD);
    await fixture.whenStable();
  });

  it('keeps the last answer and the chosen tab under the banner when asking again fails', async () => {
    const { fixture, root, httpMock } = await loaded();
    tabNamed(root, 'پایش بازرسین')?.click();
    await settle(fixture);

    await choose(fixture, root, 'تجهیز', 'اکسترودر 1');
    httpMock
      .expectOne(isDashboard)
      .flush({ title: 'Server Error' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(root.querySelector('app-error-banner')?.textContent).toContain(
      'پایش بازرسی بارگذاری نشد.',
    );
    expect(tabNamed(root, 'پایش بازرسین')?.getAttribute('aria-selected')).toBe('true');
    expect(tableRows(root, 'بازرس')[0][0]).toBe('نیکروش');
    expect(root.querySelectorAll('app-stat-tile')).toHaveLength(4);

    buttonNamed(root, 'تلاش دوباره')?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(isDashboard).flush(DASHBOARD);
    await fixture.whenStable();

    expect(root.querySelector('app-error-banner')).toBeNull();
    expect(tabNamed(root, 'پایش بازرسین')?.getAttribute('aria-selected')).toBe('true');
  });

  it('says so when the role may not read the dashboard', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideJalaliDateAdapter(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    await signInAs(Role.management, httpMock);
    const fixture = TestBed.createComponent(QcExecutionsPage);
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne('/api/qc-executions/filter-options').flush(OPTIONS);
    httpMock
      .expectOne(isDashboard)
      .flush({ title: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'شما دسترسی لازم برای مشاهده این بخش را ندارید.',
    );
  });
});
