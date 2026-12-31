import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import {
  columnTexts,
  manyRecords,
  nextPage,
  numbers,
  paginator,
  resultCount,
} from '../../ui/paged-rows/testing/paged-list';
import { AppTimeFilter, timeFilterChipLabel } from '../../ui/time-filter-dialog/time-filter';
import {
  TimeFilterDialog,
  TimeFilterDialogData,
} from '../../ui/time-filter-dialog/time-filter-dialog';
import { QcExecutionDetailsDialog } from './qc-execution-details-dialog';
import { QcExecutionHistory } from './qc-execution-history';
import { EXECUTION } from './testing/qc-execution';

const FIRST = {
  ...EXECUTION,
  id: 'x1',
  performedAt: '2026-09-23T05:30:00.000Z',
  trackingNumber: 'TR-100',
  result: 'ok' as const,
  notes: null,
  previousPerformedAt: null,
  intervalMinutes: null,
};

const HISTORY = {
  executions: [EXECUTION, FIRST],
  counts: [
    {
      equipmentId: 'e1',
      equipmentName: 'اکسترودر 1',
      activityId: 'q1',
      activityName: 'بازرسی ابعادی',
      count: 2,
    },
  ],
};

const OPTIONS = {
  equipment: [
    { id: 'e1', name: 'اکسترودر 1', retired: false },
    { id: 'e2', name: 'اکسترودر 2', retired: true },
  ],
  activities: [
    { id: 'q1', name: 'بازرسی ابعادی' },
    { id: 'q2', name: 'بازرسی ظاهری' },
  ],
  performers: [{ id: 'u1', name: 'نیکروش' }],
};

const isHistory = { method: 'POST', url: '/api/qc-executions/search' };

async function render(inputs: { equipmentId: string | null; canDelete?: boolean }) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideJalaliDateAdapter()],
  });
  const fixture = TestBed.createComponent(QcExecutionHistory);
  fixture.componentRef.setInput('equipmentId', inputs.equipmentId);
  fixture.componentRef.setInput('heading', 'سوابق انجام فعالیت‌ها');
  fixture.componentRef.setInput('canDelete', inputs.canDelete ?? false);
  TestBed.inject(ApplicationRef).tick();
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush(OPTIONS);
  const first = httpMock.expectOne(isHistory);
  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement, first };
}

async function loaded(inputs: { equipmentId: string | null; canDelete?: boolean }) {
  const context = await render(inputs);
  context.first.flush(HISTORY);
  await context.fixture.whenStable();
  return context;
}

/** The rows of the table whose header row holds `header`, each as its cells' text. */
function tableRows(root: HTMLElement, header: string): string[][] {
  const table = Array.from(root.querySelectorAll('table')).find((candidate) =>
    Array.from(candidate.querySelectorAll('th')).some(
      (cell) => cell.textContent?.trim() === header,
    ),
  );
  return Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
    Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim() ?? ''),
  );
}

const headers = (root: HTMLElement, header: string): string[] => {
  const table = Array.from(root.querySelectorAll('table')).find((candidate) =>
    Array.from(candidate.querySelectorAll('th')).some(
      (cell) => cell.textContent?.trim() === header,
    ),
  );
  return Array.from(table?.querySelectorAll('th') ?? []).map(
    (cell) => cell.textContent?.trim() ?? '',
  );
};

async function choose(
  fixture: { whenStable(): Promise<unknown> },
  root: HTMLElement,
  label: string,
  option: string,
) {
  const field = Array.from(root.querySelectorAll('mat-form-field')).find(
    (candidate) => candidate.querySelector('mat-label')?.textContent?.trim() === label,
  );
  field?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
  await fixture.whenStable();
  const options = Array.from(document.body.querySelectorAll<HTMLElement>('mat-option'));
  const texts = options.map((candidate) => candidate.textContent?.trim());
  options.find((candidate) => candidate.textContent?.trim() === option)?.click();
  // The pick starts a request, which holds stability until the test flushes it.
  TestBed.inject(ApplicationRef).tick();
  return texts;
}

describe('QcExecutionHistory', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  describe('in an equipment’s folder', () => {
    it('reads that equipment’s records only', async () => {
      const { first } = await render({ equipmentId: 'e1' });

      expect(first.request.body).toEqual({ equipmentId: 'e1' });
      first.flush(HISTORY);
    });

    it('lists each record: activity, who recorded it, when in Tehran, and the interval', async () => {
      const { root } = await loaded({ equipmentId: 'e1' });

      expect(headers(root, 'ثبت کننده')).toEqual([
        'فعالیت',
        'نتیجه',
        'ثبت کننده',
        'زمان انجام',
        'فاصله از انجام قبلی',
        'عملیات',
      ]);
      expect(tableRows(root, 'ثبت کننده').map((row) => row.slice(0, 5))).toEqual([
        ['بازرسی ابعادی', 'ایراد داشت', 'نیکروش', '۱۴۰۵/۰۷/۰۲ ۱۲:۲۰', '۱ روز و ۳ ساعت و ۲۰ دقیقه'],
        ['بازرسی ابعادی', 'مشکلی نبود', 'نیکروش', '۱۴۰۵/۰۷/۰۱ ۰۹:۰۰', 'بدون سابقه قبلی'],
      ]);
    });

    it('counts the records per activity, without an equipment column or filter', async () => {
      const { root } = await loaded({ equipmentId: 'e1' });

      expect(headers(root, 'تعداد')).toEqual(['فعالیت', 'تعداد']);
      expect(tableRows(root, 'تعداد')).toEqual([['بازرسی ابعادی', '۲']]);
      const labels = Array.from(root.querySelectorAll('mat-label')).map((label) =>
        label.textContent?.trim(),
      );
      expect(labels).not.toContain('تجهیز');
      expect(labels).toEqual(expect.arrayContaining(['فعالیت', 'ثبت کننده', 'شماره ردیابی']));
    });

    it('asks again for the activity chosen', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: 'e1' });

      expect(await choose(fixture, root, 'فعالیت', 'بازرسی ظاهری')).toEqual([
        'همه',
        'بازرسی ابعادی',
        'بازرسی ظاهری',
      ]);
      const request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ activityId: 'q2', equipmentId: 'e1' });
      request.flush({ executions: [], counts: [] });
      await fixture.whenStable();

      expect(root.textContent).toContain('سابقه‌ای با این فیلترها یافت نشد.');
    });

    it('asks again for the tracking number typed, once typing pauses', async () => {
      const { root, httpMock } = await loaded({ equipmentId: 'e1' });

      const field = Array.from(root.querySelectorAll('mat-form-field')).find(
        (candidate) => candidate.querySelector('mat-label')?.textContent?.trim() === 'شماره ردیابی',
      );
      const input = field!.querySelector('input')!;
      input.value = 'TR-10';
      input.dispatchEvent(new Event('input'));

      const request: TestRequest = await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        return httpMock.expectOne(isHistory);
      });
      expect(request.request.body).toMatchObject({ trackingNumber: 'TR-10' });
      request.flush(HISTORY);
    });

    it('says when the equipment has no record yet', async () => {
      const { fixture, root, first } = await render({ equipmentId: 'e1' });
      first.flush({ executions: [], counts: [] });
      await fixture.whenStable();

      expect(root.textContent).toContain('هنوز سابقه‌ای ثبت نشده است.');
      expect(root.querySelector('table')).toBeNull();
    });
  });

  describe('in the plant-wide report', () => {
    it('reads every record, and names the equipment in the rows and the counts', async () => {
      const { root, first, fixture } = await render({ equipmentId: null });
      expect(first.request.body).toEqual({});
      first.flush(HISTORY);
      await fixture.whenStable();

      expect(headers(root, 'ثبت کننده')[0]).toBe('تجهیز');
      expect(tableRows(root, 'تعداد')).toEqual([['اکسترودر 1', 'بازرسی ابعادی', '۲']]);
    });

    it('filters by equipment, retired equipment marked', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: null });

      expect(await choose(fixture, root, 'تجهیز', 'اکسترودر 2 (کنار گذاشته شده)')).toEqual([
        'همه',
        'اکسترودر 1',
        'اکسترودر 2 (کنار گذاشته شده)',
      ]);
      const request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ equipmentId: 'e2' });
      request.flush(HISTORY);
    });
  });

  describe('the time filter', () => {
    const SHIFTS = [
      { date: '1405/07/01', name: 'صبح' },
      { date: '1405/07/02', name: 'صبح' },
    ];
    const TWO_MORNINGS: AppTimeFilter = { kind: 'shifts', shifts: SHIFTS };
    const REMOVE = `حذف فیلتر ${timeFilterChipLabel(TWO_MORNINGS)}`;

    const button = (root: HTMLElement, name: string) =>
      Array.from(root.querySelectorAll('button')).find(
        (candidate) =>
          (candidate.getAttribute('aria-label') ?? candidate.textContent?.trim()) === name,
      );
    const timeButton = (root: HTMLElement) =>
      root.querySelector<HTMLButtonElement>('button[aria-label^="فیلتر بازه زمانی"]');

    /** Opens its dialog, which answers with `result` at once. */
    function chooseTime(root: HTMLElement, result: unknown): TimeFilterDialogData {
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);
      timeButton(root)?.click();
      TestBed.inject(ApplicationRef).tick();
      expect(open).toHaveBeenLastCalledWith(TimeFilterDialog, expect.anything());
      return open.mock.lastCall?.[1]?.data as TimeFilterDialogData;
    }

    it('is one idle button in place of the two dates', async () => {
      const { root } = await loaded({ equipmentId: null });

      expect(timeButton(root)?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
      expect(root.textContent).not.toContain('از تاریخ');
      expect(root.textContent).not.toContain('تا تاریخ');
    });

    it('sends the chosen shifts with the folder’s equipment, and is lifted by its chip', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: 'e1' });

      chooseTime(root, TWO_MORNINGS);
      let request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ shifts: SHIFTS, equipmentId: 'e1' });
      request.flush(HISTORY);
      await fixture.whenStable();
      expect(timeButton(root)?.getAttribute('aria-label')).toBe(
        'فیلتر بازه زمانی، ۲ مقدار انتخاب شده',
      );

      button(root, REMOVE)?.click();
      TestBed.inject(ApplicationRef).tick();
      request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ equipmentId: 'e1' });
      request.flush(HISTORY);
      await fixture.whenStable();
      expect(button(root, REMOVE)).toBeUndefined();
    });

    it('sends a free range, which may have one bound', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: null });

      const data = chooseTime(root, {
        kind: 'range',
        from: '2026-09-22T20:30:00.000Z',
        to: undefined,
      });

      expect(data.bothBounds).toBeUndefined();
      const request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ from: '2026-09-22T20:30:00.000Z' });
      request.flush(HISTORY);
      await fixture.whenStable();
    });

    it('is cleared with the others from an empty list', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: 'e1' });
      chooseTime(root, TWO_MORNINGS);
      httpMock.expectOne(isHistory).flush({ executions: [], counts: [] });
      await fixture.whenStable();
      expect(root.textContent).toContain('سابقه‌ای با این فیلترها یافت نشد.');

      button(root, 'پاک کردن فیلترها')?.click();
      TestBed.inject(ApplicationRef).tick();

      const request = httpMock.expectOne(isHistory);
      expect(request.request.body).toEqual({ equipmentId: 'e1' });
      request.flush(HISTORY);
      await fixture.whenStable();
    });

    it('reopens on the filter in use, with the shift calendar to read', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: 'e1' });
      chooseTime(root, TWO_MORNINGS);
      httpMock.expectOne(isHistory).flush(HISTORY);
      await fixture.whenStable();

      const data = chooseTime(root, '');

      expect(data.current).toEqual(TWO_MORNINGS);
      httpMock.expectNone(isHistory);
      data.loadDays('2026-09-23', '2026-09-24').subscribe();
      httpMock.expectOne('/api/shift-calendar/days?from=2026-09-23&to=2026-09-24').flush([]);
      data.loadPreset('current').subscribe();
      httpMock.expectOne('/api/shift-calendar/recent-shifts?preset=current').flush([]);
    });
  });

  describe('pages', () => {
    /** 25 records told apart by who recorded them, «بازرس 001» … «بازرس 025». */
    const MANY_HISTORY = {
      executions: manyRecords((n) => ({
        ...EXECUTION,
        id: `x${n}`,
        performedByName: `بازرس ${n}`,
      })),
      counts: HISTORY.counts,
    };

    const recorders = (root: HTMLElement) => columnTexts(root, 'performedBy');
    const named = (from: number, to: number) => numbers(from, to).map((n) => `بازرس ${n}`);

    async function loadedWith(answer: object) {
      const context = await render({ equipmentId: 'e1' });
      context.first.flush(answer);
      await context.fixture.whenStable();
      return context;
    }

    it('shows 10 at a time', async () => {
      const { fixture, root } = await loadedWith(MANY_HISTORY);

      expect(recorders(root)).toEqual(named(1, 10));
      await nextPage(fixture, root);
      await nextPage(fixture, root);
      expect(recorders(root)).toEqual(named(21, 25));
    });

    it('counts every record', async () => {
      const { root } = await loadedWith(MANY_HISTORY);

      expect(resultCount(root)).toBe('۲۵ نتیجه');
    });

    it('has no paginator for 10 records', async () => {
      const { root } = await loadedWith({
        ...MANY_HISTORY,
        executions: MANY_HISTORY.executions.slice(0, 10),
      });

      expect(paginator(root)).toBeNull();
    });

    it('shows only the error when a later read fails', async () => {
      const { fixture, root, httpMock } = await loadedWith(MANY_HISTORY);

      fixture.componentInstance.reload();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(isHistory).flush(null, { status: 500, statusText: 'Server Error' });
      httpMock
        .expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' })
        .flush(OPTIONS);
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')).not.toBeNull();
      expect(paginator(root)).toBeNull();
    });

    it('starts from the first page for a new filter', async () => {
      const { fixture, root, httpMock } = await loadedWith(MANY_HISTORY);
      await nextPage(fixture, root);

      await choose(fixture, root, 'فعالیت', 'بازرسی ظاهری');
      httpMock.expectOne(isHistory).flush(MANY_HISTORY);
      await fixture.whenStable();

      expect(recorders(root)).toEqual(named(1, 10));
    });

    it('leaves the counts whole', async () => {
      const counts = manyRecords(
        (n) => ({ ...HISTORY.counts[0], activityId: `q${n}`, activityName: `فعالیت ${n}` }),
        12,
      );
      const { root } = await loadedWith({ ...MANY_HISTORY, counts });

      expect(tableRows(root, 'تعداد')).toHaveLength(12);
      expect(tableRows(root, 'ثبت کننده')).toHaveLength(10);
    });
  });

  it('re-reads the filter options with the records when asked to reload', async () => {
    const { fixture, httpMock } = await loaded({ equipmentId: 'e1' });

    fixture.componentInstance.reload();
    TestBed.inject(ApplicationRef).tick();

    httpMock.expectOne(isHistory).flush(HISTORY);
    httpMock.expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' }).flush(OPTIONS);
    await fixture.whenStable();
  });

  describe('a row’s details', () => {
    function stubDetails(outcome: 'deleted' | undefined) {
      return vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(outcome) } as MatDialogRef<unknown, unknown>);
    }

    const detailsButton = (root: HTMLElement) =>
      Array.from(root.querySelectorAll('button')).find(
        (button) => button.getAttribute('aria-label') === 'جزئیات بازرسی ابعادی ۱۴۰۵/۰۷/۰۲ ۱۲:۲۰',
      );

    it('opens the record in full, with the deletion offered as the page allows', async () => {
      const { fixture, root } = await loaded({ equipmentId: 'e1', canDelete: true });
      const open = stubDetails(undefined);

      detailsButton(root)?.click();
      await fixture.whenStable();

      expect(open).toHaveBeenCalledWith(QcExecutionDetailsDialog, {
        data: { execution: EXECUTION, canDelete: true },
      });
    });

    it('re-reads the records and says so after a deletion', async () => {
      const { fixture, root, httpMock } = await loaded({ equipmentId: 'e1', canDelete: true });
      stubDetails('deleted');
      const changed = vi.fn();
      fixture.componentInstance.changed.subscribe(changed);

      detailsButton(root)?.click();
      TestBed.inject(ApplicationRef).tick();

      httpMock.expectOne(isHistory).flush({ ...HISTORY, executions: [FIRST] });
      // A deleted record can take the last of a recorder or an activity with it.
      httpMock
        .expectOne({ method: 'GET', url: '/api/qc-executions/filter-options' })
        .flush(OPTIONS);
      await fixture.whenStable();
      expect(changed).toHaveBeenCalled();
      expect(tableRows(root, 'ثبت کننده')).toHaveLength(1);
    });
  });
});
