import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fromJalaliDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import {
  AppShiftDay,
  AppShiftPreset,
  AppShiftRef,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { AppTimeFilter } from './time-filter';
import { TimeFilterDialog, TimeFilterDialogData } from './time-filter-dialog';

const EMPTY_NOTICE = 'برای این بازه شیفتی تعریف نشده است.';
const PRESET_ERROR = 'شیفت‌های این بازه خوانده نشد. دوباره تلاش کنید.';
const NOTHING_SELECTED = 'دست‌کم یک شیفت را انتخاب کنید.';

const ref = (day: number, name: string): AppShiftRef => ({ date: `1405/10/${day}`, name });

/** A day of the calendar with these shifts; the dialog reads nothing of their hours. */
const dayOf = (day: number, ...names: string[]): AppShiftDay => ({
  date: `1405/10/${day}`,
  startsAt: '',
  endsAt: '',
  programName: null,
  corrected: false,
  segments: names.map((name) => ({
    name,
    from: '',
    to: '',
    startsAt: '',
    endsAt: '',
    closedGap: false,
  })),
});

/** 1405/10/16, as every spec here starts on it, is 2027-01-06. */
const THREE_DAYS = [dayOf(16, 'صبح', 'شب'), dayOf(17, 'صبح', 'تعطیل'), dayOf(18, 'صبح', 'شب')];

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe('TimeFilterDialog', () => {
  let dialogRef: MatDialogRef<TimeFilterDialog, AppTimeFilter>;
  let root: HTMLElement;
  const loadDays = vi.fn<TimeFilterDialogData['loadDays']>();
  const loadPreset = vi.fn<TimeFilterDialogData['loadPreset']>();
  const closed = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 6, 9) });
    loadDays.mockReset().mockReturnValue(of(THREE_DAYS));
    loadPreset.mockReset().mockReturnValue(of([]));
    closed.mockReset();
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    vi.useRealTimers();
  });

  const tick = () => TestBed.inject(ApplicationRef).tick();
  const settle = () => TestBed.inject(ApplicationRef).whenStable();

  /** In a real `MatDialog`, whose way of closing the late answers below depend on. */
  function openPending(current?: AppTimeFilter, bothBounds?: true) {
    TestBed.configureTestingModule({ providers: [provideJalaliDateAdapter()] });
    const data: TimeFilterDialogData = { current, bothBounds, loadDays, loadPreset };
    dialogRef = TestBed.inject(MatDialog).open(TimeFilterDialog, { data });
    dialogRef.afterClosed().subscribe(closed);
    tick();
    root = document.querySelector<HTMLElement>('app-time-filter-dialog')!;
  }

  async function open(current?: AppTimeFilter, bothBounds?: true) {
    openPending(current, bothBounds);
    await settle();
  }

  const button = (name: string) =>
    [...root.querySelectorAll('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    )!;

  async function press(name: string) {
    button(name).click();
    await settle();
  }

  const input = (label: string) =>
    [...root.querySelectorAll('mat-form-field')]
      .find((field) => text(field.querySelector('mat-label')) === label)
      ?.querySelector('input');

  /** Picks a day in the calendar of a field, `monthsBack` before the one it opens on, or after it. */
  function pickDay(label: string, day: string, monthsBack = 0) {
    input(label)!.click();
    tick();
    const calendar = [...document.querySelectorAll('mat-datepicker-content')].at(-1)!;
    const turn = monthsBack < 0 ? '.mat-calendar-next-button' : '.mat-calendar-previous-button';
    for (let month = 0; month < Math.abs(monthsBack); month++) {
      calendar.querySelector<HTMLButtonElement>(turn)!.click();
      tick();
    }
    [...calendar.querySelectorAll<HTMLElement>('.mat-calendar-body-cell')]
      .find((cell) => text(cell) === day)!
      .click();
    tick();
  }

  const listboxes = () => [...root.querySelectorAll('mat-chip-listbox')];
  const nameOf = (listbox: Element) =>
    text(document.getElementById(listbox.getAttribute('aria-labelledby') ?? ''));
  const options = (listbox: Element) => [
    ...listbox.querySelectorAll<HTMLElement>('[role="option"]'),
  ];
  const optionName = (option: Element) =>
    text(option.querySelector('.mdc-evolution-chip__text-label'));
  /** «۱۴۰۵/۱۰/۱۶: صبح، شب», a row each. */
  const rows = () =>
    listboxes().map(
      (listbox) => `${nameOf(listbox)}: ${options(listbox).map(optionName).join('، ')}`,
    );
  const selected = () =>
    listboxes().flatMap((listbox) =>
      options(listbox)
        .filter((option) => option.getAttribute('aria-selected') === 'true')
        .map((option) => `${optionName(option)} ${nameOf(listbox)}`),
    );

  async function tap(row: number, name: string) {
    options(listboxes()[row])
      .find((option) => optionName(option) === name)!
      .click();
    await settle();
  }

  const alerts = () => [...root.querySelectorAll('[role="alert"]')].map(text);
  const errors = () => [...root.querySelectorAll('mat-error')].map(text);
  const statuses = () => [...root.querySelectorAll('[role="status"]')].map(text).filter(Boolean);

  /** What the dialog closed with, once it has. */
  async function result(): Promise<unknown> {
    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
    expect(closed).toHaveBeenCalledOnce();
    return closed.mock.calls[0][0];
  }

  /** The dialog takes the focus once its opening animation ends. */
  const openingEnds = () =>
    vi.waitFor(() => expect(root.closest('mat-dialog-container')).toBe(document.activeElement));

  const stayedOpen = () => expect(dialogRef.getState()).toBe(0);

  describe('by shifts', () => {
    it('opens on today, and reads that day', async () => {
      await open();

      expect(input('از روز')?.value).toBe('1405/10/16');
      expect(input('تا روز')?.value).toBe('1405/10/16');
      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2027-01-06', '2027-01-06');
    });

    it('takes today from Tehran’s clock, as the calendar does', async () => {
      vi.setSystemTime(new Date('2027-01-06T21:00:00.000Z'));
      await open();

      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2027-01-07', '2027-01-07');
    });

    it('has a row for each date, with every name once', async () => {
      loadDays.mockReturnValue(
        of([dayOf(16, 'صبح'), dayOf(16, 'شیفت ۲', 'صبح'), dayOf(17, 'تعطیل', 'صبح', 'تعطیل')]),
      );
      await open();

      expect(rows()).toEqual(['۱۴۰۵/۱۰/۱۶: صبح، شیفت ۲', '۱۴۰۵/۱۰/۱۷: تعطیل، صبح']);
    });

    it('closes with the tapped shifts of days apart, in the calendar’s order', async () => {
      await open();
      await tap(2, 'شب');
      await tap(0, 'شب');
      expect(statuses()).toEqual(['۲ شیفت انتخاب شده']);

      await press('اعمال');

      expect(await result()).toEqual({ kind: 'shifts', shifts: [ref(16, 'شب'), ref(18, 'شب')] });
    });

    it('releases a shift tapped again', async () => {
      await open();
      await tap(0, 'شب');
      await tap(0, 'صبح');
      await tap(0, 'شب');

      expect(selected()).toEqual(['صبح ۱۴۰۵/۱۰/۱۶']);
    });

    it('replaces the selection with one shift of every day, or with all', async () => {
      await open();
      await tap(0, 'صبح');

      await press('فقط شب');
      expect(selected()).toEqual(['شب ۱۴۰۵/۱۰/۱۶', 'شب ۱۴۰۵/۱۰/۱۸']);

      await press('همه');
      expect(selected()).toHaveLength(6);
      expect(selected()).toContain('تعطیل ۱۴۰۵/۱۰/۱۷');
      expect(statuses()).toEqual(['۶ شیفت انتخاب شده']);
    });

    it('closes the quick button of a shift no day has', async () => {
      await open();

      expect(button('فقط عصر').disabled).toBe(true);
      expect(button('فقط صبح').disabled).toBe(false);
    });

    it('refuses to apply with nothing selected, and takes a selection after it', async () => {
      await open();
      await press('اعمال');

      expect(alerts()).toEqual([NOTHING_SELECTED]);
      stayedOpen();

      await tap(0, 'شب');
      expect(alerts()).toEqual([]);
      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: [ref(16, 'شب')] });
    });

    it('reads 31 days, and refuses 32 without reading them', async () => {
      await open();
      loadDays.mockClear();

      pickDay('از روز', '۱۵', 1);
      await settle();
      expect(errors()).toEqual(['بازه حداکثر ۳۱ روز است.']);
      expect(input('تا روز')?.getAttribute('aria-invalid')).toBe('true');
      expect(loadDays).not.toHaveBeenCalled();
      expect(rows()).toEqual([]);

      pickDay('از روز', '۱۶');
      await settle();
      expect(errors()).toEqual([]);
      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2026-12-07', '2027-01-06');
    });

    it('refuses an end before the start', async () => {
      await open();
      pickDay('از روز', '۱۷');
      await settle();

      expect(errors()).toEqual(['روز پایان نباید پیش از روز آغاز باشد.']);
    });

    it('asks for a day that was cleared', async () => {
      await open();
      input('از روز')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
      await settle();

      expect(errors()).toEqual(['روز آغاز را انتخاب کنید.']);
      expect(rows()).toEqual([]);
    });

    it('doesn’t read the days again for a selection', async () => {
      await open();
      await tap(0, 'شب');

      expect(loadDays).toHaveBeenCalledOnce();
    });

    it('keeps the selected shifts a new range still has, and drops the others for good', async () => {
      await open();
      await tap(0, 'شب');
      await tap(2, 'شب');

      loadDays.mockReturnValue(of([dayOf(16, 'صبح'), dayOf(17, 'شب'), dayOf(18, 'شب')]));
      pickDay('تا روز', '۱۸');
      await settle();
      expect(selected()).toEqual(['شب ۱۴۰۵/۱۰/۱۸']);

      loadDays.mockReturnValue(of(THREE_DAYS));
      pickDay('تا روز', '۱۹');
      await settle();
      expect(selected()).toEqual(['شب ۱۴۰۵/۱۰/۱۸']);
    });

    it('shows that it reads, can’t be applied meanwhile, and ignores the answer of an old range', async () => {
      const [first, second] = [new Subject<AppShiftDay[]>(), new Subject<AppShiftDay[]>()];
      loadDays.mockReturnValueOnce(first).mockReturnValueOnce(second);
      openPending();
      expect(root.querySelector('mat-progress-bar')).not.toBeNull();
      expect(button('اعمال').disabled).toBe(true);

      pickDay('تا روز', '۱۷');
      expect(first.observed).toBe(false);
      second.next([dayOf(17, 'شب')]);
      second.complete();
      await settle();

      expect(rows()).toEqual(['۱۴۰۵/۱۰/۱۷: شب']);
      expect(root.querySelector('mat-progress-bar')).toBeNull();
      expect(button('اعمال').disabled).toBe(false);
    });

    it('says that a range has no shifts', async () => {
      loadDays.mockReturnValue(of([]));
      await open();

      expect(statuses()).toEqual([EMPTY_NOTICE]);
      expect(button('همه').disabled).toBe(true);
    });

    it('shows a failed read, which can be tried again', async () => {
      loadDays.mockReturnValueOnce(throwError(() => new Error('x')));
      await open();
      expect(alerts()[0]).toContain('شیفت‌ها بارگذاری نشد.');
      expect(button('اعمال').disabled).toBe(true);

      await press('تلاش دوباره');

      expect(alerts()).toEqual([]);
      expect(rows()).toHaveLength(3);
      // The button is gone with its banner, and focus would fall out of the dialog.
      expect(document.activeElement).toBe(input('از روز'));
    });

    it('starts from the shifts in use, and forgets the preset they came from', async () => {
      const shifts = [ref(18, 'شب'), ref(16, 'صبح')];
      await open({ kind: 'shifts', shifts, preset: 'previous-week' });

      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2027-01-06', '2027-01-08');
      expect(selected()).toEqual(['صبح ۱۴۰۵/۱۰/۱۶', 'شب ۱۴۰۵/۱۰/۱۸']);

      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: [ref(16, 'صبح'), ref(18, 'شب')] });
    });
  });

  describe('across day ranges', () => {
    const on = (date: string, name: string): AppShiftRef => ({ date, name });
    const dayOn = (date: string, ...names: string[]): AppShiftDay => ({
      ...dayOf(16, ...names),
      date,
    });
    const MORNINGS_APART = [on('1403/04/01', 'صبح'), on('1403/05/01', 'صبح')];

    /** Answers with the days of the asked range alone, as the server does. */
    function calendarOf(...days: AppShiftDay[]) {
      loadDays.mockImplementation((from, to) =>
        of(
          days.filter(({ date }) => {
            const day = toIsoCalendarDate(fromJalaliDate(date));
            return from <= day && day <= to;
          }),
        ),
      );
    }

    /** The first day alone of the month so many before the shown one, or after it. */
    async function showFirstOfMonth(monthsBack: number) {
      pickDay('از روز', '۱', monthsBack);
      pickDay('تا روز', '۱', monthsBack);
      await settle();
    }

    const elsewhere = () =>
      [...root.querySelectorAll('[role="group"]')].find(
        (group) => nameOf(group) === 'انتخاب‌شده در روزهای دیگر:',
      );
    const removers = () => [...(elsewhere()?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const listedElsewhere = () => removers().map((remover) => remover.getAttribute('aria-label'));
    const removerOf = (shift: string) => `حذف «${shift}» از انتخاب‌ها`;

    beforeEach(() => {
      vi.setSystemTime(new Date(2024, 6, 22, 9));
      calendarOf(dayOn('1403/04/01', 'صبح', 'شب'), dayOn('1403/05/01', 'صبح', 'شب'));
    });

    it('closes with the shifts of days further apart than one range holds, by date', async () => {
      await open();
      await tap(0, 'صبح');
      expect(elsewhere()).toBeUndefined();

      await showFirstOfMonth(1);
      expect(rows()).toEqual(['۱۴۰۳/۰۴/۰۱: صبح، شب']);
      await tap(0, 'صبح');
      expect(statuses()).toEqual(['۲ شیفت انتخاب شده']);

      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: MORNINGS_APART });
    });

    it('lists the shifts selected on other days, each with a button that drops it', async () => {
      await open({ kind: 'shifts', shifts: [on('1403/04/01', 'صبح'), on('1403/04/01', 'شب')] });
      await showFirstOfMonth(-1);
      await tap(0, 'صبح');

      expect(removers().map((remover) => text(remover.parentElement))).toEqual([
        'صبح ۱۴۰۳/۰۴/۰۱',
        'شب ۱۴۰۳/۰۴/۰۱',
      ]);
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۴/۰۱'), removerOf('شب ۱۴۰۳/۰۴/۰۱')]);
      expect(listboxes()).toHaveLength(1);

      await press(removerOf('صبح ۱۴۰۳/۰۴/۰۱'));

      expect(listedElsewhere()).toEqual([removerOf('شب ۱۴۰۳/۰۴/۰۱')]);
      await press('اعمال');
      expect(await result()).toEqual({
        kind: 'shifts',
        shifts: [on('1403/04/01', 'شب'), on('1403/05/01', 'صبح')],
      });
    });

    it('moves focus to the next of them, and to the days after the last', async () => {
      calendarOf(...['01', '02', '03'].map((day) => dayOn(`1403/03/${day}`, 'صبح')));
      await open({
        kind: 'shifts',
        shifts: [on('1403/03/01', 'صبح'), on('1403/03/02', 'صبح'), on('1403/03/03', 'صبح')],
      });
      await showFirstOfMonth(-2);
      await openingEnds();

      await press(removerOf('صبح ۱۴۰۳/۰۳/۰۱'));
      expect(document.activeElement).toBe(removers()[0]);
      expect(listedElsewhere()[0]).toBe(removerOf('صبح ۱۴۰۳/۰۳/۰۲'));

      await press(removerOf('صبح ۱۴۰۳/۰۳/۰۳'));
      expect(document.activeElement).toBe(removers()[0]);

      await press(removerOf('صبح ۱۴۰۳/۰۳/۰۲'));
      expect(elsewhere()).toBeUndefined();
      expect(document.activeElement).toBe(input('از روز'));
    });

    it('replaces the selection of the shown days alone with a quick button', async () => {
      await open({ kind: 'shifts', shifts: [on('1403/04/01', 'شب')] });
      await showFirstOfMonth(-1);

      await press('همه');
      expect(statuses()).toEqual(['۳ شیفت انتخاب شده']);
      await press('فقط صبح');
      expect(selected()).toEqual(['صبح ۱۴۰۳/۰۵/۰۱']);

      await press('اعمال');
      expect(await result()).toEqual({
        kind: 'shifts',
        shifts: [on('1403/04/01', 'شب'), on('1403/05/01', 'صبح')],
      });
    });

    it('drops a shift a shown day no longer has, and keeps those of other days', async () => {
      await open({
        kind: 'shifts',
        shifts: [on('1403/03/01', 'صبح'), on('1403/05/01', 'عصر'), on('1403/05/01', 'صبح')],
      });

      expect(selected()).toEqual(['صبح ۱۴۰۳/۰۵/۰۱']);
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۳/۰۱')]);
      expect(statuses()).toEqual(['۲ شیفت انتخاب شده']);
    });

    it('applies them from days without a shift of their own', async () => {
      calendarOf(dayOn('1403/04/01', 'صبح'));
      await open({ kind: 'shifts', shifts: [on('1403/04/01', 'صبح')] });
      await showFirstOfMonth(-1);
      expect(statuses()).toEqual([EMPTY_NOTICE, '۱ شیفت انتخاب شده']);

      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: [on('1403/04/01', 'صبح')] });
    });

    it('loses none while the days are read, or couldn’t be', async () => {
      await open({ kind: 'shifts', shifts: [on('1403/04/01', 'صبح')] });
      const answer = new Subject<AppShiftDay[]>();
      loadDays.mockReturnValueOnce(answer);
      pickDay('از روز', '۱', -1);
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۴/۰۱')]);
      pickDay('تا روز', '۱', -1);
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۴/۰۱')]);
      expect(statuses()).toEqual(['۱ شیفت انتخاب شده']);

      answer.error(new Error('x'));
      await settle();
      expect(alerts()[0]).toContain('شیفت‌ها بارگذاری نشد.');
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۴/۰۱')]);

      await press('تلاش دوباره');
      await press('فقط صبح');
      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: MORNINGS_APART });
    });

    it('opens on the last 31 days of a longer selection, with the earlier ones listed', async () => {
      await open({ kind: 'shifts', shifts: MORNINGS_APART });

      expect(errors()).toEqual([]);
      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2024-06-22', '2024-07-22');
      expect(input('از روز')?.value).toBe('1403/04/02');
      expect(selected()).toEqual(['صبح ۱۴۰۳/۰۵/۰۱']);
      expect(listedElsewhere()).toEqual([removerOf('صبح ۱۴۰۳/۰۴/۰۱')]);
    });

    it.each([
      [400, []],
      [401, ['حداکثر ۴۰۰ شیفت را می‌توان انتخاب کرد.']],
    ])('takes up to the 400 shifts the API does: %i of them', async (count, refusal) => {
      const names = Array.from({ length: count }, (_, index) => `شیفت ${index + 1}`);
      const shifts = names.map((name) => on('1403/04/01', name));
      calendarOf(dayOn('1403/04/01', ...names));
      await open({ kind: 'shifts', shifts });
      await showFirstOfMonth(-1);

      await press('اعمال');

      expect(alerts()).toEqual(refusal);
      if (refusal.length) {
        stayedOpen();
      } else {
        expect(await result()).toEqual({ kind: 'shifts', shifts });
      }
    });

    it('opens on all of a selection 31 days long', async () => {
      await open({ kind: 'shifts', shifts: [on('1403/04/01', 'صبح'), on('1403/04/31', 'صبح')] });

      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2024-06-21', '2024-07-21');
    });
  });

  describe('a preset', () => {
    it('is one of five, under the filter’s heading and name', async () => {
      await open();

      expect(text(root.querySelector('h2'))).toBe('فیلتر بازه زمانی');
      const group = root.querySelector('[aria-labelledby="time-filter-presets"]');
      expect([...(group?.querySelectorAll('button') ?? [])].map(text)).toEqual([
        'شیفت جاری',
        'شیفت قبلی',
        'روز قبلی',
        'هفته قبلی',
        'ماه قبلی',
      ]);
      expect(root.querySelector('mat-button-toggle-group')?.getAttribute('aria-label')).toBe(
        'نوع فیلتر بازه زمانی',
      );
    });

    it.each<[string, AppShiftPreset]>([
      ['شیفت جاری', 'current'],
      ['شیفت قبلی', 'previous'],
      ['روز قبلی', 'previous-day'],
      ['هفته قبلی', 'previous-week'],
      ['ماه قبلی', 'previous-month'],
    ])('«%s» closes with what it resolves to', async (label, preset) => {
      const shifts = [ref(16, 'شب')];
      loadPreset.mockReturnValue(of(shifts));
      await open();

      await press(label);

      expect(loadPreset).toHaveBeenCalledExactlyOnceWith(preset);
      expect(await result()).toEqual({ kind: 'shifts', shifts, preset });
    });

    it('that means no shift says so, and stays open until another is pressed', async () => {
      await open();
      await press('شیفت جاری');
      expect(statuses()).toContain(EMPTY_NOTICE);
      stayedOpen();

      loadPreset.mockReturnValue(of([ref(15, 'شب')]));
      await press('شیفت قبلی');
      expect(await result()).toMatchObject({ preset: 'previous' });
    });

    it('that fails says so, and can be pressed again', async () => {
      loadPreset.mockReturnValueOnce(throwError(() => new Error('x')));
      await open();
      await press('روز قبلی');
      expect(alerts()).toEqual([PRESET_ERROR]);
      stayedOpen();

      loadPreset.mockReturnValue(of([ref(16, 'شب')]));
      await press('روز قبلی');
      expect(await result()).toMatchObject({ preset: 'previous-day' });
    });

    it('gives way to a refused «اعمال», whose alert is then the only one', async () => {
      loadPreset.mockReturnValueOnce(throwError(() => new Error('x')));
      await open();
      await press('روز قبلی');
      await press('اعمال');

      expect(alerts()).toEqual([NOTHING_SELECTED]);
    });

    it('is asked for once, however often it is pressed', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();

      button('روز قبلی').click();
      button('روز قبلی').click();
      tick();
      button('شیفت قبلی').click();
      tick();
      expect(loadPreset).toHaveBeenCalledExactlyOnceWith('previous-day');

      answer.next([ref(16, 'شب')]);
      answer.complete();
      await settle();
      expect(await result()).toMatchObject({ preset: 'previous-day' });
    });

    it('is dropped once the range changes', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();
      button('روز قبلی').click();
      tick();

      pickDay('تا روز', '۱۸');
      expect(answer.observed).toBe(false);
      await settle();
      stayedOpen();
    });

    it('is dropped once the mode changes', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();
      button('روز قبلی').click();
      tick();

      button('بازهٔ دلخواه').click();
      tick();

      expect(answer.observed).toBe(false);
      await settle();
      stayedOpen();
    });

    it.each([
      ['a shift is tapped', () => options(listboxes()[0])[1].click()],
      ['a quick button is pressed', () => button('فقط شب').click()],
    ])('is dropped once %s, which is then what applies', async (_when, pick) => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      loadDays.mockReturnValue(of([dayOf(16, 'صبح', 'شب')]));
      await open();
      button('روز قبلی').click();
      tick();

      pick();
      tick();

      expect(answer.observed).toBe(false);
      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: [ref(16, 'شب')] });
    });

    it('survives the dialog dropping stale shifts from the selection by itself', async () => {
      const [days, answer] = [new Subject<AppShiftDay[]>(), new Subject<AppShiftRef[]>()];
      loadDays.mockReturnValue(days);
      loadPreset.mockReturnValue(answer);
      openPending({ kind: 'shifts', shifts: [ref(16, 'عصر')] });
      button('روز قبلی').click();
      tick();

      days.next([dayOf(16, 'صبح')]);
      days.complete();
      await vi.waitFor(() => {
        tick();
        expect(rows()).toHaveLength(1);
      });

      expect(answer.observed).toBe(true);
      answer.next([ref(16, 'صبح')]);
      answer.complete();
      expect(await result()).toMatchObject({ preset: 'previous-day' });
    });

    it('changes nothing when it answers after «انصراف»', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();
      button('روز قبلی').click();
      tick();

      button('انصراف').click();
      // Within the closing animation, when a second close would still replace the first's result.
      answer.next([ref(16, 'شب')]);
      tick();

      expect(await result()).toBeFalsy();
    });
  });

  describe('by a free range', () => {
    const FROM = new Date(2027, 0, 6, 8).toISOString();
    const TO = new Date(2027, 0, 7, 20).toISOString();

    it('closes with its bounds as instants, one of them open', async () => {
      await open();
      await press('بازهٔ دلخواه');
      expect(input('از روز')).toBeUndefined();
      await press('اکنون برای آغاز بازه');

      await press('اعمال');

      expect(await result()).toEqual({
        kind: 'range',
        from: new Date(2027, 0, 6, 9).toISOString(),
        to: undefined,
      });
    });

    it('starts from the range in use, and reads no days for it', async () => {
      await open({ kind: 'range', from: FROM, to: TO });

      expect(loadDays).not.toHaveBeenCalled();
      expect(input('از تاریخ')?.value).toBe('1405/10/16');
      expect(input('تا تاریخ')?.value).toBe('1405/10/17');

      await press('اعمال');
      expect(await result()).toEqual({ kind: 'range', from: FROM, to: TO });
    });

    it('refuses an end before the start', async () => {
      await open({ kind: 'range', from: TO, to: FROM });
      await press('اعمال');

      expect(errors()).toEqual(['پایان بازه نباید پیش از آغاز آن باشد.']);
      stayedOpen();
    });

    it('refuses a range without a bound', async () => {
      await open();
      await press('بازهٔ دلخواه');
      await press('اعمال');

      expect(alerts()).toEqual(['آغاز یا پایان بازه را انتخاب کنید.']);
      stayedOpen();
    });

    describe('for a page that needs both bounds', () => {
      it.each([
        ['آغاز', 'پایان', 'تا تاریخ'],
        ['پایان', 'آغاز', 'از تاریخ'],
      ])('refuses the %s alone, on the field of the other', async (picked, missing, field) => {
        await open(undefined, true);
        await openingEnds();
        // The wait has moved the fake clock on.
        vi.setSystemTime(new Date(2027, 0, 6, 9));
        await press('بازهٔ دلخواه');
        await press(`اکنون برای ${picked} بازه`);

        await press('اعمال');

        expect(errors()).toEqual([`${missing} بازه را انتخاب کنید.`]);
        expect(input(field)?.getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(input(field));
        stayedOpen();

        await press(`اکنون برای ${missing} بازه`);
        expect(errors()).toEqual([]);
        await press('اعمال');
        const now = new Date(2027, 0, 6, 9).toISOString();
        expect(await result()).toEqual({ kind: 'range', from: now, to: now });
      });

      it('asks for the two when there is neither', async () => {
        await open(undefined, true);
        await press('بازهٔ دلخواه');
        await press('اعمال');

        expect(errors()).toEqual([]);
        expect(alerts()).toEqual(['آغاز و پایان بازه را انتخاب کنید.']);
        stayedOpen();
      });
    });

    it('keeps the selected shifts while the mode is switched and back', async () => {
      await open();
      await tap(0, 'شب');
      await press('بازهٔ دلخواه');
      await press('بر اساس شیفت');

      expect(selected()).toEqual(['شب ۱۴۰۵/۱۰/۱۶']);
    });
  });
});
