import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import {
  columnTexts,
  manyRecords,
  MANY,
  nextPage,
  numbers,
  paginator,
  resultCount,
  searchFor,
} from '../../ui/paged-rows/testing/paged-list';
import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
import { AppTimeFilter } from '../../ui/time-filter-dialog/time-filter';
import {
  TimeFilterDialog,
  TimeFilterDialogData,
} from '../../ui/time-filter-dialog/time-filter-dialog';
import { ConfirmDeletePmExecutionDialog } from './confirm-delete-pm-execution-dialog';
import { PmExecutionDetailsDialog } from './pm-execution-details-dialog';
import { PmHistorySection } from './pm-history-section';
import { accessibleName, controlNamed, region, squeeze, texts } from './testing/pm-plans-queries';

const HISTORY = [
  {
    kind: 'executed',
    id: 'x1',
    planItemId: 'p1',
    activityName: 'تعویض روغن',
    dueDate: '2026-09-23',
    performedAt: '2026-09-23T07:00:00.000Z',
    performedBy: 'مسلمی',
    status: 'on_time',
    notes: null,
    daysLate: null,
    activitySpecialty: 'mechanical',
    operatingHours: 1250.5,
  },
];

describe('PmHistorySection — «سابقه PM» in an equipment’s folder', () => {
  let fixture: ComponentFixture<PmHistorySection>;
  let httpMock: HttpTestingController;
  let root: HTMLElement;

  const tick = () => TestBed.inject(ApplicationRef).tick();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideJalaliDateAdapter()],
    });
    fixture = TestBed.createComponent(PmHistorySection);
    httpMock = TestBed.inject(HttpTestingController);
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    httpMock.verify();
  });

  const render = async (
    equipment = { id: 'e1', name: 'اکسترودر 1' },
    answer: (request: ReturnType<HttpTestingController['expectOne']>) => void = (request) =>
      request.flush(HISTORY),
  ): Promise<void> => {
    fixture.componentRef.setInput('equipmentId', equipment.id);
    fixture.componentRef.setInput('equipmentName', equipment.name);
    tick();
    const request = httpMock.expectOne({
      method: 'POST',
      url: `/api/equipment/${equipment.id}/maintenance-history/search`,
    });
    expect(request.request.body).toEqual({});
    answer(request);
    await fixture.whenStable();
  };

  const history = () => region(root, 'سابقه PM');

  it('shows what was done, newest first, without its notes', async () => {
    await render();

    const table = history()!.querySelector('table')!;
    expect(texts(table.querySelectorAll('thead th'))).toEqual([
      'فعالیت',
      'موعد',
      'انجام دهنده',
      'زمان انجام',
      'وضعیت',
      'عملیات',
    ]);
    const cells = texts(table.querySelectorAll('tbody tr')[0].querySelectorAll('td'));
    expect(cells.slice(0, 3)).toEqual(['تعویض روغن', '۱۴۰۵/۰۷/۰۱', 'مسلمی']);
    expect(cells[3]).toMatch(/^۱۴۰۵\/۰۷\/۰۱ [۰-۹]{2}:[۰-۹]{2}$/);
    expect(cells.slice(4)).toEqual(['بموقع', 'جزئیات']);
  });

  it('lines every value up under its own column header', async () => {
    await render();

    expect(endAlignedColumns(history()!.querySelector('table')!)).toEqual({
      headers: [false, true, false, true, false, false],
      cells: [false, true, false, true, false, false],
    });
  });

  it('opens a row’s details from its «جزئیات», named by the activity and due date', async () => {
    await render();
    const open = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({} as MatDialogRef<unknown>);

    controlNamed(root, 'جزئیات تعویض روغن ۱۴۰۵/۰۷/۰۱')!.click();

    expect(open).toHaveBeenCalledWith(PmExecutionDetailsDialog, {
      data: { equipmentName: 'اکسترودر 1', execution: { ...HISTORY[0], notes: '' } },
    });
  });

  it('offers no deletion unless the System Admin may delete', async () => {
    await render();

    expect(controlNamed(root, 'حذف سابقه')).toBeUndefined();
  });

  describe("the System Admin's deletion of one execution (issue #110)", () => {
    beforeEach(() => {
      fixture.componentRef.setInput('canDelete', true);
    });

    const deleteButton = () => controlNamed(history()!, 'حذف سابقه') as HTMLButtonElement;

    it('offers «حذف سابقه» on each row, described by its activity and due date', async () => {
      await render();

      const button = deleteButton();
      expect(accessibleName(button)).toBe('حذف سابقه');
      const description = (button.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => squeeze(root.querySelector(`#${id}`)?.textContent))
        .join(' ');
      expect(description).toBe('تعویض روغن ۱۴۰۵/۰۷/۰۱');
    });

    it('deletes behind a confirmation, then re-reads the history and reports the change', async () => {
      await render();
      let changes = 0;
      fixture.componentInstance.changed.subscribe(() => changes++);
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown, unknown>);

      deleteButton().click();
      tick();

      expect(open).toHaveBeenCalledWith(ConfirmDeletePmExecutionDialog, {
        data: { equipmentId: 'e1', execution: { ...HISTORY[0], notes: '' } },
      });
      httpMock.expectOne('/api/equipment/e1/maintenance-history/search').flush([]);
      await fixture.whenStable();
      expect(changes).toBe(1);
    });

    it('changes nothing when the deletion is not confirmed', async () => {
      await render();
      let changes = 0;
      fixture.componentInstance.changed.subscribe(() => changes++);
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(false),
      } as MatDialogRef<unknown, unknown>);

      deleteButton().click();
      await fixture.whenStable();

      expect(changes).toBe(0);
    });
  });

  describe('its filters (issue #112)', () => {
    const MIXED = [
      HISTORY[0],
      {
        ...HISTORY[0],
        id: 'x2',
        activityName: 'بررسی تابلو برق',
        activitySpecialty: 'electrical',
      },
      { ...HISTORY[0], id: 'x3', activityName: 'گریسکاری' },
    ];

    const activities = () => texts(history()!.querySelectorAll('tbody td.mat-column-activity'));

    const search = async (text: string) => {
      const input = history()!.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };

    const chooseSpecialty = async (text: string) => {
      const field = Array.from(history()!.querySelectorAll('mat-form-field')).find(
        (candidate) => squeeze(candidate.querySelector('mat-label')?.textContent) === 'تخصص',
      );
      field?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
      await fixture.whenStable();
      Array.from(document.body.querySelectorAll<HTMLElement>('mat-option'))
        .find((option) => squeeze(option.textContent) === text)
        ?.click();
      await fixture.whenStable();
    };

    const labels = () =>
      texts(history()!.querySelectorAll('mat-label')).map((label) => label.replace(' *', ''));

    it('offers a name search and «تخصص»', async () => {
      await render(undefined, (request) => request.flush(MIXED));

      expect(labels()).toEqual(expect.arrayContaining(['جستجوی فعالیت', 'تخصص']));
    });

    it('narrows by name and by specialty together, and counts what is left', async () => {
      await render(undefined, (request) => request.flush(MIXED));

      await chooseSpecialty('مکانیک');
      expect(activities()).toEqual(['تعویض روغن', 'گریسکاری']);
      await search('گریس');
      expect(activities()).toEqual(['گریسکاری']);
      expect(squeeze(history()!.textContent)).toContain('۱ نتیجه');
    });

    it('shows each filter as a chip and clears them all', async () => {
      await render(undefined, (request) => request.flush(MIXED));
      await chooseSpecialty('برق');

      const strip = history()!.querySelector('[role="group"][aria-label="فیلترهای فعال"]');
      expect(squeeze(strip?.textContent)).toContain('تخصص: برق');
      controlNamed(strip!, 'پاک کردن همه')!.click();
      await fixture.whenStable();

      expect(activities()).toHaveLength(3);
    });

    it('says when nothing matches, and offers to clear the filters', async () => {
      await render(undefined, (request) => request.flush(MIXED));
      await search('ناموجود');

      expect(squeeze(history()!.textContent)).toContain('سابقه‌ای با این فیلترها یافت نشد.');
      controlNamed(history()!, 'پاک کردن فیلترها')!.click();
      await fixture.whenStable();
      expect(activities()).toHaveLength(3);
    });

    // In the sheet's bar, not its body: there they would push the table sideways on a phone.
    it('puts its search and filters in the sheet’s bar, its chips above the table', async () => {
      await render(undefined, (request) => request.flush(MIXED));
      await chooseSpecialty('برق');

      const bar = history()!.querySelector('.data-sheet__bar')!;
      expect(bar.querySelector('input[type="search"]')).not.toBeNull();
      expect(bar.querySelector('.history-filters')).not.toBeNull();
      expect(history()!.querySelector('.data-sheet__body [aria-label="فیلترهای فعال"]')).toBeNull();
    });

    it('offers no filters while nothing has been recorded', async () => {
      await render(undefined, (request) => request.flush([]));

      expect(history()!.querySelector('mat-form-field')).toBeNull();
    });
  });

  describe('missed occurrences (issue #114)', () => {
    const MISSED = {
      kind: 'missed',
      id: null,
      planItemId: 'p1',
      activityName: 'تعویض روغن',
      activitySpecialty: 'mechanical',
      dueDate: '2026-08-24',
      performedAt: null,
      performedBy: null,
      status: 'missed',
      notes: null,
      daysLate: null,
      operatingHours: null,
    };

    const rows = () => Array.from(history()!.querySelectorAll<HTMLElement>('tbody tr'));

    it('lists a missed due date «انجام نشده», with «-» for who and when', async () => {
      await render(undefined, (request) => request.flush([HISTORY[0], MISSED]));

      const cells = texts(rows()[1].querySelectorAll('td'));
      expect(cells).toEqual(['تعویض روغن', '۱۴۰۵/۰۶/۰۲', '-', '-', 'انجام نشده', '']);
    });

    it('sets a missed row apart from the work that was done', async () => {
      await render(undefined, (request) => request.flush([HISTORY[0], MISSED]));

      expect(rows()[1].classList.contains('history-row--missed')).toBe(true);
      expect(rows()[0].classList.contains('history-row--missed')).toBe(false);
    });

    it('offers «جزئیات» and «حذف سابقه» only on work that was done', async () => {
      fixture.componentRef.setInput('canDelete', true);
      await render(undefined, (request) => request.flush([HISTORY[0], MISSED]));

      expect(rows()[1].querySelectorAll('button')).toHaveLength(0);
      expect(
        Array.from(rows()[0].querySelectorAll('button')).map((button) => accessibleName(button)),
      ).toEqual(['جزئیات تعویض روغن ۱۴۰۵/۰۷/۰۱', 'حذف سابقه']);
    });

    it('narrows missed rows by name and specialty like the others', async () => {
      await render(undefined, (request) =>
        request.flush([
          HISTORY[0],
          MISSED,
          { ...MISSED, activityName: 'بررسی تابلو برق', activitySpecialty: 'electrical' },
        ]),
      );
      const input = history()!.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = 'تابلو';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();

      expect(texts(history()!.querySelectorAll('tbody td.mat-column-activity'))).toEqual([
        'بررسی تابلو برق',
      ]);
    });
  });

  describe('«بازه زمانی», asked of the API (issue #209)', () => {
    const SHIFTS = [
      { date: '1405/07/06', name: 'صبح' },
      { date: '1405/07/08', name: 'شب' },
    ];
    const TWO_SHIFTS: AppTimeFilter = { kind: 'shifts', shifts: SHIFTS };

    const timeButton = () =>
      history()!.querySelector<HTMLButtonElement>('button[aria-label^="فیلتر بازه زمانی"]');

    const historyRequest = () => httpMock.expectOne('/api/equipment/e1/maintenance-history/search');

    /** Opens its dialog, which answers with `result` at once. */
    function chooseTime(result: AppTimeFilter | undefined): TimeFilterDialogData {
      const open = vi
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);
      timeButton()!.click();
      tick();
      expect(open).toHaveBeenLastCalledWith(TimeFilterDialog, expect.anything());
      return open.mock.lastCall?.[1]?.data as TimeFilterDialogData;
    }

    async function answer(entries: object[] = HISTORY): Promise<unknown> {
      const request = historyRequest();
      request.flush(entries);
      await fixture.whenStable();
      return request.request.body;
    }

    const chips = () =>
      Array.from(
        history()!.querySelectorAll('[aria-label="فیلترهای فعال"] button[aria-label^="حذف فیلتر"]'),
      ).map((button) => button.getAttribute('aria-label'));

    it('is one idle button in place of the two dates, on a history read whole', async () => {
      await render();

      expect(timeButton()?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
      expect(history()!.textContent).not.toContain('از تاریخ');
      expect(history()!.textContent).not.toContain('تا تاریخ');
      expect(chips()).toEqual([]);
    });

    it('reads the history of the chosen shifts, and whole again once its chip is removed', async () => {
      await render();

      expect(chooseTime(TWO_SHIFTS).current).toBeUndefined();

      expect(await answer()).toEqual({ shifts: SHIFTS });
      expect(timeButton()?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی، ۲ مقدار انتخاب شده');
      expect(chips()).toEqual(['حذف فیلتر بازه زمانی: صبح ۱۴۰۵/۰۷/۰۶، شب ۱۴۰۵/۰۷/۰۸']);

      history()!.querySelector<HTMLButtonElement>('button[aria-label^="حذف فیلتر"]')!.click();
      tick();
      expect(await answer()).toEqual({});
      expect(timeButton()?.getAttribute('aria-label')).toBe('فیلتر بازه زمانی');
    });

    it('opens the dialog on the filter in use', async () => {
      await render();
      chooseTime(TWO_SHIFTS);
      await answer();

      expect(chooseTime(undefined).current).toEqual(TWO_SHIFTS);
    });

    it('takes a free range with one bound, its chip naming that bound alone', async () => {
      await render();
      const from = new Date(2026, 8, 1, 8, 0).toISOString();

      chooseTime({ kind: 'range', from, to: undefined });

      expect(await answer()).toEqual({
        from,
        to: new Date(2100, 11, 31, 23, 59, 59, 999).toISOString(),
      });
      expect(chips()).toEqual(['حذف فیلتر بازه زمانی: از ۱۴۰۵/۰۶/۱۰ ۰۸:۰۰']);
    });

    it('keeps the filters on screen when the time finds nothing, offering to clear them', async () => {
      await render();
      chooseTime(TWO_SHIFTS);
      await answer([]);

      expect(timeButton()).not.toBeNull();
      expect(squeeze(history()!.textContent)).toContain('سابقه‌ای با این فیلترها یافت نشد.');
      expect(squeeze(history()!.textContent)).not.toContain('هنوز انجامی');

      controlNamed(history()!, 'پاک کردن فیلترها')!.click();
      tick();
      expect(await answer()).toEqual({});
    });

    it('lifts the time filter with every other one', async () => {
      await render();
      chooseTime(TWO_SHIFTS);
      await answer();

      controlNamed(history()!, 'پاک کردن همه')!.click();
      tick();

      expect(await answer()).toEqual({});
      expect(chips()).toEqual([]);
    });

    it('keeps the search narrowing what the shifts found', async () => {
      await render();
      chooseTime(TWO_SHIFTS);
      await answer([HISTORY[0], { ...HISTORY[0], id: 'x3', activityName: 'گریسکاری' }]);

      await searchFor(fixture, root, 'گریس');

      expect(columnTexts(root, 'activity')).toEqual(['گریسکاری']);
    });

    it('drops the read of an earlier filter for the newer one', async () => {
      await render();
      chooseTime(TWO_SHIFTS);
      const earlier = historyRequest();

      chooseTime({ kind: 'shifts', shifts: [SHIFTS[1]] });

      expect(earlier.cancelled).toBe(true);
      expect(await answer()).toEqual({ shifts: [SHIFTS[1]] });
    });

    it('reads again with the same filter after a deletion', async () => {
      fixture.componentRef.setInput('canDelete', true);
      await render();
      chooseTime(TWO_SHIFTS);
      await answer();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(true),
      } as MatDialogRef<unknown, unknown>);

      controlNamed(history()!, 'حذف سابقه')!.click();
      tick();

      expect(await answer([])).toEqual({ shifts: SHIFTS });
    });

    // A read that left before the deletion may still hold the deleted row.
    it('replaces a read still pending when a deletion ends', async () => {
      fixture.componentRef.setInput('canDelete', true);
      await render();
      chooseTime(TWO_SHIFTS);
      const overtaken = historyRequest();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(true),
      } as MatDialogRef<unknown, unknown>);

      controlNamed(history()!, 'حذف سابقه')!.click();
      tick();

      expect(overtaken.cancelled).toBe(true);
      expect(await answer([])).toEqual({ shifts: SHIFTS });
    });

    it('starts from the first page when the time changes', async () => {
      const many = manyRecords((n) => ({
        ...HISTORY[0],
        id: `x${n}`,
        activityName: `فعالیت ${n}`,
      }));
      await render(undefined, (request) => request.flush(many));
      await nextPage(fixture, root);

      chooseTime(TWO_SHIFTS);
      await answer(many);

      expect(columnTexts(root, 'activity')[0]).toBe('فعالیت 001');
    });
  });

  describe('pages', () => {
    /** 25 executions named «فعالیت 001» … «فعالیت 025», newest first as the API gives them. */
    const MANY_EXECUTIONS = manyRecords((n) => ({
      ...HISTORY[0],
      id: `x${n}`,
      activityName: `فعالیت ${n}`,
    }));

    const activities = () => columnTexts(root, 'activity');
    const named = (from: number, to: number) => numbers(from, to).map((n) => `فعالیت ${n}`);

    it('shows 10 at a time', async () => {
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS));

      expect(activities()).toEqual(named(1, 10));
      await nextPage(fixture, root);
      await nextPage(fixture, root);
      expect(activities()).toEqual(named(21, 25));
    });

    it('counts every record', async () => {
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS));

      expect(resultCount(root)).toBe('۲۵ نتیجه');
    });

    it('has no paginator for 10 records', async () => {
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS.slice(0, 10)));

      expect(paginator(root)).toBeNull();
    });

    it('shows only the error when a later read fails', async () => {
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS));

      fixture.componentInstance.reload();
      tick();
      httpMock
        .expectOne('/api/equipment/e1/maintenance-history/search')
        .flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(history()?.querySelector('[role="alert"]')).not.toBeNull();
      expect(paginator(root)).toBeNull();
    });

    it('searches every page', async () => {
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS));
      await nextPage(fixture, root);

      await searchFor(fixture, root, 'فعالیت 001');

      expect(activities()).toEqual(['فعالیت 001']);
    });

    it('keeps the page after a deletion', async () => {
      fixture.componentRef.setInput('canDelete', true);
      await render(undefined, (request) => request.flush(MANY_EXECUTIONS));
      await nextPage(fixture, root);
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(true),
      } as MatDialogRef<unknown, unknown>);

      controlNamed(history()!, 'حذف سابقه')!.click();
      tick();
      const answer = MANY_EXECUTIONS.slice(1);
      expect(answer).toHaveLength(MANY - 1);
      httpMock.expectOne('/api/equipment/e1/maintenance-history/search').flush(answer);
      await fixture.whenStable();

      expect(activities()).toEqual(answer.slice(10, 20).map((entry) => entry.activityName));
    });
  });

  it('says when nothing has been recorded yet', async () => {
    await render(undefined, (request) => request.flush([]));

    expect(history()?.querySelector('table')).toBeNull();
    expect(history()?.textContent).toContain('هنوز انجامی برای این تجهیز ثبت نشده است.');
  });

  it('offers to retry when the history cannot be read', async () => {
    await render(undefined, (request) =>
      request.flush(null, { status: 500, statusText: 'Server Error' }),
    );

    expect(history()?.querySelector('[role="alert"]')?.textContent).toContain(
      'سابقهٔ PM بارگذاری نشد.',
    );
    controlNamed(root, 'تلاش دوباره')!.click();
    tick();
    httpMock.expectOne('/api/equipment/e1/maintenance-history/search').flush(HISTORY);
    await fixture.whenStable();

    expect(history()?.querySelector('table')).not.toBeNull();
  });
});
