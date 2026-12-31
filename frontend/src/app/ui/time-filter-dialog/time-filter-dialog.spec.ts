import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  function openPending(current?: AppTimeFilter) {
    TestBed.configureTestingModule({ providers: [provideJalaliDateAdapter()] });
    const data: TimeFilterDialogData = { current, loadDays, loadPreset };
    dialogRef = TestBed.inject(MatDialog).open(TimeFilterDialog, { data });
    dialogRef.afterClosed().subscribe(closed);
    tick();
    root = document.querySelector<HTMLElement>('app-time-filter-dialog')!;
  }

  async function open(current?: AppTimeFilter) {
    openPending(current);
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

  /** Picks a day in the calendar of a field, `monthsBack` before the one it opens on. */
  function pickDay(label: string, day: string, monthsBack = 0) {
    input(label)!.click();
    tick();
    const calendar = [...document.querySelectorAll('mat-datepicker-content')].at(-1)!;
    for (let month = 0; month < monthsBack; month++) {
      calendar.querySelector<HTMLButtonElement>('.mat-calendar-previous-button')!.click();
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
      await open({ kind: 'shifts', shifts, preset: 'last-7-days' });

      expect(loadDays).toHaveBeenCalledExactlyOnceWith('2027-01-06', '2027-01-08');
      expect(selected()).toEqual(['صبح ۱۴۰۵/۱۰/۱۶', 'شب ۱۴۰۵/۱۰/۱۸']);

      await press('اعمال');
      expect(await result()).toEqual({ kind: 'shifts', shifts: [ref(16, 'صبح'), ref(18, 'شب')] });
    });
  });

  describe('a preset', () => {
    it.each<[string, AppShiftPreset]>([
      ['شیفت جاری', 'current'],
      ['شیفت قبل', 'previous'],
      ['امروز', 'today'],
      ['۷ روز گذشته', 'last-7-days'],
      ['۳۰ روز گذشته', 'last-30-days'],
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
      await press('شیفت قبل');
      expect(await result()).toMatchObject({ preset: 'previous' });
    });

    it('that fails says so, and can be pressed again', async () => {
      loadPreset.mockReturnValueOnce(throwError(() => new Error('x')));
      await open();
      await press('امروز');
      expect(alerts()).toEqual([PRESET_ERROR]);
      stayedOpen();

      loadPreset.mockReturnValue(of([ref(16, 'شب')]));
      await press('امروز');
      expect(await result()).toMatchObject({ preset: 'today' });
    });

    it('gives way to a refused «اعمال», whose alert is then the only one', async () => {
      loadPreset.mockReturnValueOnce(throwError(() => new Error('x')));
      await open();
      await press('امروز');
      await press('اعمال');

      expect(alerts()).toEqual([NOTHING_SELECTED]);
    });

    it('is asked for once, however often it is pressed', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();

      button('امروز').click();
      button('امروز').click();
      tick();
      button('شیفت قبل').click();
      tick();
      expect(loadPreset).toHaveBeenCalledExactlyOnceWith('today');

      answer.next([ref(16, 'شب')]);
      answer.complete();
      await settle();
      expect(await result()).toMatchObject({ preset: 'today' });
    });

    it('is dropped once the range changes', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();
      button('امروز').click();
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
      button('امروز').click();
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
      button('امروز').click();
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
      button('امروز').click();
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
      expect(await result()).toMatchObject({ preset: 'today' });
    });

    it('changes nothing when it answers after «انصراف»', async () => {
      const answer = new Subject<AppShiftRef[]>();
      loadPreset.mockReturnValue(answer);
      await open();
      button('امروز').click();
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

    it('keeps the selected shifts while the mode is switched and back', async () => {
      await open();
      await tap(0, 'شب');
      await press('بازهٔ دلخواه');
      await press('بر اساس شیفت');

      expect(selected()).toEqual(['شب ۱۴۰۵/۱۰/۱۶']);
    });
  });
});
