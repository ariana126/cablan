import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import {
  AppCurrentShift,
  AppShiftDay,
  AppShiftProgram,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ConfirmCancelShiftProgramDialog } from './confirm-cancel-shift-program-dialog';
import { ShiftDayCorrectionDialog } from './shift-day-correction-dialog';
import { ShiftProgramDialog } from './shift-program-dialog';
import { ShiftProgramsPage } from './shift-programs-page';
import { text } from './testing/shift-dialog';
import {
  CURRENT,
  dayOf,
  REPAIRS,
  segment,
  tehran,
  WEEKLY,
  workday,
} from './testing/shift-fixtures';

const PROGRAMS_URL = '/api/shift-programs';
const CURRENT_URL = '/api/shift-calendar/current';
const daysUrl = (from: string, to: string) => `/api/shift-calendar/days?from=${from}&to=${to}`;
/** Saturday 1405/10/12 to Friday 1405/10/18. */
const THIS_WEEK = daysUrl('2027-01-02', '2027-01-08');
const ENDED: AppShiftProgram = { ...WEEKLY, id: 'old', name: 'برنامه پیشین', status: 'ended' };

interface Answers {
  programs?: AppShiftProgram[];
  current?: AppCurrentShift | null;
  days?: AppShiftDay[];
}

/** An answer reaches its resource, and the first week, which waits for the running shift, is asked for. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.inject(ApplicationRef).tick();
}

function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideJalaliDateAdapter()],
  });
  const fixture = TestBed.createComponent(ShiftProgramsPage);
  const root = fixture.nativeElement as HTMLElement;
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.inject(ApplicationRef).tick();

  const answer = async (
    { programs = [WEEKLY, REPAIRS, ENDED], current = CURRENT, days = [] }: Answers = {},
    week = THIS_WEEK,
  ) => {
    httpMock.expectOne(PROGRAMS_URL).flush(programs);
    httpMock.expectOne(CURRENT_URL).flush(current);
    await settled();
    httpMock.expectOne(week).flush(days);
    await fixture.whenStable();
  };
  const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('button')];
  const nameOf = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? text(button);
  return {
    fixture,
    root,
    httpMock,
    answer,
    buttonNames: () => buttons().map(nameOf),
    button: (name: string) => buttons().find((candidate) => nameOf(candidate) === name)!,
    current: () => text(root.querySelector('.current-shift__value')),
    rows: () =>
      [...root.querySelectorAll('tr[mat-row]')].map((row) =>
        [...row.querySelectorAll('td')].slice(0, 4).map(text),
      ),
    days: () => [...root.querySelectorAll<HTMLElement>('article')],
    dayNames: () =>
      [...root.querySelectorAll('article')].map((day) =>
        text(root.querySelector(`#${day.getAttribute('aria-labelledby')}`)),
      ),
    segments: (position: number) =>
      [...root.querySelectorAll('article')[position].querySelectorAll('li')].map(text),
  };
}

function stubDialog(result: boolean) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, boolean>);
}

describe('ShiftProgramsPage', () => {
  beforeEach(() => {
    // 1405/10/16 20:00 in Tehran, a Wednesday.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(tehran(6, '20:00')) });
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('opens with «برنامه شیفت» as its heading and offers a new program', async () => {
    const { answer, root, button } = setUp();
    await answer();

    expect(text(root.querySelector('h1'))).toBe('برنامه شیفت');
    expect(button('تعریف برنامه جدید')).toBeDefined();
  });

  describe('the current shift', () => {
    it('is named with its day and its hours', async () => {
      const { answer, current } = setUp();
      await answer();

      expect(current()).toBe('شب ۱۴۰۵/۱۰/۱۶, ۱۸:۰۰ تا ۰۶:۰۰');
    });

    it('is none while no program is defined', async () => {
      const { answer, current } = setUp();
      await answer({ programs: [], current: null });

      expect(current()).toBe('هنوز برنامه شیفتی تعریف نشده است');
    });

    it('is none while the first program is still ahead', async () => {
      const { answer, current } = setUp();
      await answer({ programs: [REPAIRS], current: null });

      expect(current()).toBe('هیچ شیفتی در جریان نیست');
    });
  });

  describe('the programs', () => {
    it('are listed with their start, their cycle and their status', async () => {
      const { answer, rows } = setUp();
      await answer();

      expect(rows()).toEqual([
        ['برنامه هفتگی', '۱۴۰۵/۱۰/۱۲ ۰۶:۰۰', '۷ روز، تکرارشونده', 'در حال اجرا'],
        ['برنامه تعمیرات سالانه', '۱۴۰۵/۱۰/۱۸ ۰۶:۰۰', '۲ روز، یک باره', 'شروع نشده'],
        ['برنامه پیشین', '۱۴۰۵/۱۰/۱۲ ۰۶:۰۰', '۷ روز، تکرارشونده', 'تمام شده'],
      ]);
    });

    it('are edited and cancelled only before they start', async () => {
      const { answer, buttonNames } = setUp();
      await answer();

      expect(buttonNames().filter((name) => /^(ویرایش|لغو)/.test(name))).toEqual([
        'ویرایش برنامه تعمیرات سالانه',
        'لغو برنامه تعمیرات سالانه',
      ]);
    });

    it('say so when there is none', async () => {
      const { answer, root } = setUp();
      await answer({ programs: [], current: null });

      expect(root.textContent).toContain('هیچ برنامه‌ای یافت نشد.');
    });
  });

  describe('the days', () => {
    it('draw each segment in order, a gap as «تعطیل», and mark the running one', async () => {
      const { answer, dayNames, segments } = setUp();
      await answer({
        days: [
          dayOf('1405/10/15', [
            segment('صبح', [5, '06:00'], [5, '14:00']),
            segment('تعطیل', [5, '14:00'], [6, '06:00'], true),
          ]),
          workday('1405/10/16', 6),
        ],
      });

      expect(dayNames()).toEqual(['سه‌شنبه ۱۴۰۵/۱۰/۱۵', 'چهارشنبه ۱۴۰۵/۱۰/۱۶']);
      expect(segments(0)).toEqual(['صبح ۰۶:۰۰ تا ۱۴:۰۰', 'تعطیل ۱۴:۰۰ تا ۰۶:۰۰']);
      expect(segments(1)).toEqual(['صبح ۰۶:۰۰ تا ۱۸:۰۰', 'شب ۱۸:۰۰ تا ۰۶:۰۰ در جریان']);
    });

    it('mark a corrected one', async () => {
      const { answer, days } = setUp();
      const corrected = { ...workday('1405/10/15', 5), corrected: true };
      await answer({ days: [corrected, workday('1405/10/16', 6)] });

      expect(days().map((day) => day.textContent?.includes('(اصلاح‌شده)'))).toEqual([true, false]);
    });

    it('are two on a date a program cut in half, each corrected on its own', async () => {
      const { answer, dayNames, segments, buttonNames, button } = setUp();
      const morning = dayOf('1405/10/16', [segment('صبح', [6, '06:00'], [6, '18:00'])]);
      const evening = dayOf('1405/10/16', [segment('شب', [6, '18:00'], [7, '18:00'])]);
      await answer({ days: [morning, evening] });

      expect(dayNames()).toEqual(['چهارشنبه ۱۴۰۵/۱۰/۱۶', 'چهارشنبه ۱۴۰۵/۱۰/۱۶، از ۱۸:۰۰']);
      expect(segments(0)).toEqual(['صبح ۰۶:۰۰ تا ۱۸:۰۰']);
      expect(segments(1)).toEqual(['شب ۱۸:۰۰ تا ۱۸:۰۰ در جریان']);
      expect(buttonNames().filter((name) => name.startsWith('اصلاح'))).toEqual([
        'اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۶',
        'اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۶، از ۱۸:۰۰',
      ]);

      const open = stubDialog(false);
      button('اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۶').click();
      button('اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۶، از ۱۸:۰۰').click();
      expect(open.mock.calls.map(([, config]) => config?.data)).toEqual([
        { day: morning },
        { day: evening },
      ]);
      expect(open.mock.calls.map(([component]) => component)).toEqual([
        ShiftDayCorrectionDialog,
        ShiftDayCorrectionDialog,
      ]);
    });

    // 03:00 on Saturday 1405/10/19: the night shift began on Friday, the last day of the week before.
    it('open on the week of the running shift’s day, not of today', async () => {
      vi.setSystemTime(new Date(tehran(9, '03:00')));
      const { answer, segments, httpMock } = setUp();
      httpMock.expectNone(daysUrl('2027-01-09', '2027-01-15'));

      const night = segment('شب', [8, '18:00'], [9, '06:00']);
      await answer({
        current: { date: '1405/10/18', ...night },
        days: [dayOf('1405/10/18', [segment('صبح', [8, '06:00'], [8, '18:00']), night])],
      });

      expect(segments(0)).toEqual(['صبح ۰۶:۰۰ تا ۱۸:۰۰', 'شب ۱۸:۰۰ تا ۰۶:۰۰ در جریان']);
    });

    it('open on this week while no shift is running', async () => {
      vi.setSystemTime(new Date(tehran(9, '03:00')));
      const { answer, root } = setUp();

      await answer({ current: null }, daysUrl('2027-01-09', '2027-01-15'));

      expect(text(root.querySelector('.week'))).toBe('هفته ۱۴۰۵/۱۰/۱۹ تا ۱۴۰۵/۱۰/۲۵');
    });

    it('turn a week back and forth', async () => {
      const { answer, button, httpMock, fixture, dayNames, root } = setUp();
      await answer();
      expect(text(root.querySelector('.week'))).toBe('هفته ۱۴۰۵/۱۰/۱۲ تا ۱۴۰۵/۱۰/۱۸');
      expect(root.textContent).toContain('در این هفته برنامه شیفتی وجود ندارد.');

      button('هفته بعد').click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(daysUrl('2027-01-09', '2027-01-15')).flush([workday('1405/10/19', 9)]);
      await fixture.whenStable();
      expect(dayNames()).toEqual(['شنبه ۱۴۰۵/۱۰/۱۹']);

      button('هفته قبل').click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(THIS_WEEK).flush([]);
      await fixture.whenStable();
      expect(text(root.querySelector('.week'))).toBe('هفته ۱۴۰۵/۱۰/۱۲ تا ۱۴۰۵/۱۰/۱۸');
    });

    it('go to the week of a chosen date, and on from there', async () => {
      const { answer, button, httpMock, fixture, root } = setUp();
      await answer();
      const field = [...root.querySelectorAll('mat-form-field')].find(
        (candidate) => text(candidate.querySelector('mat-label')) === 'رفتن به تاریخ',
      );
      expect(field?.querySelector('button')?.getAttribute('aria-label')).toBe(
        'باز کردن تقویم رفتن به تاریخ',
      );

      // Friday 1405/10/25, the last day of its week.
      field!.querySelector('input')!.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell')]
        .find((cell) => text(cell) === '۲۵')!
        .click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(daysUrl('2027-01-09', '2027-01-15')).flush([]);
      await fixture.whenStable();

      button('هفته قبل').click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(THIS_WEEK).flush([]);
      await fixture.whenStable();
      expect(field?.querySelector('input')?.value).toBe('');
    });

    // The API reads the years 2000 to 2100: 1378/10/11, a Saturday, to 1479/10/10, a Friday.
    it.each([
      ['2000-01-01', '2000-01-07', 'هفته قبل', 'هفته بعد', '۱۱', '۳۰'],
      ['2100-12-25', '2100-12-31', 'هفته بعد', 'هفته قبل', '۱', '۱۰'],
    ])(
      'end where the API’s do, in the week of %s',
      async (from, to, closed, open, firstDay, lastDay) => {
        vi.setSystemTime(new Date(`${from}T08:30:00Z`));
        const { answer, button, fixture } = setUp();
        await answer({ current: null }, daysUrl(from, to));
        expect([button(closed).disabled, button(open).disabled]).toEqual([true, false]);

        button('باز کردن تقویم رفتن به تاریخ').click();
        await fixture.whenStable();
        const offered = [
          ...document.querySelectorAll('.mat-calendar-body-cell:not(.mat-calendar-body-disabled)'),
        ].map(text);
        expect([offered[0], offered.at(-1)]).toEqual([firstDay, lastDay]);
      },
    );
  });

  describe('after a change', () => {
    it.each([
      ['تعریف برنامه جدید', ShiftProgramDialog, {}],
      ['ویرایش برنامه تعمیرات سالانه', ShiftProgramDialog, { program: REPAIRS }],
      ['لغو برنامه تعمیرات سالانه', ConfirmCancelShiftProgramDialog, { program: REPAIRS }],
      [
        'اصلاح شیفت‌های این روز ۱۴۰۵/۱۰/۱۶',
        ShiftDayCorrectionDialog,
        { day: workday('1405/10/16', 6) },
      ],
    ])('by «%s», everything is read again', async (name, component, data) => {
      const { answer, button } = setUp();
      await answer({ days: [workday('1405/10/16', 6)] });
      const open = stubDialog(true);

      button(name).click();
      TestBed.inject(ApplicationRef).tick();

      expect(open.mock.calls[0][0]).toBe(component);
      expect(open.mock.calls[0][1]?.data).toEqual(data);
      await answer({ days: [workday('1405/10/16', 6)] });
    });

    it('keeps the rows and days on screen while they are read again', async () => {
      const { answer, button, rows, days } = setUp();
      await answer({ days: [workday('1405/10/16', 6)] });
      stubDialog(true);

      button('ویرایش برنامه تعمیرات سالانه').click();
      TestBed.inject(ApplicationRef).tick();

      expect(rows()).toHaveLength(3);
      expect(days()).toHaveLength(1);
      await answer();
    });

    it('stays on the week the visitor turned to', async () => {
      const { answer, button, httpMock, fixture, root } = setUp();
      const nextWeek = daysUrl('2027-01-09', '2027-01-15');
      await answer();
      button('هفته بعد').click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(nextWeek).flush([]);
      await fixture.whenStable();
      stubDialog(true);

      button('ویرایش برنامه تعمیرات سالانه').click();
      TestBed.inject(ApplicationRef).tick();
      await answer({}, nextWeek);

      expect(text(root.querySelector('.week'))).toBe('هفته ۱۴۰۵/۱۰/۱۹ تا ۱۴۰۵/۱۰/۲۵');
    });

    it('moves focus to «تعریف برنامه جدید» once a program is cancelled', async () => {
      const { answer, button, root } = setUp();
      document.body.append(root);
      await answer();
      stubDialog(true);

      button('لغو برنامه تعمیرات سالانه').click();
      TestBed.inject(ApplicationRef).tick();

      expect(document.activeElement).toBe(button('تعریف برنامه جدید'));
      await answer({ programs: [WEEKLY] });
    });

    it('reads nothing when a dialog was dismissed', async () => {
      const { answer, button } = setUp();
      await answer();
      stubDialog(false);

      button('تعریف برنامه جدید').click();
      TestBed.inject(ApplicationRef).tick();
    });
  });

  it('says a role without access is refused, and offers nothing', async () => {
    const { fixture, httpMock, root, buttonNames } = setUp();
    for (const url of [PROGRAMS_URL, CURRENT_URL, THIS_WEEK]) {
      httpMock.expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });
      await settled();
    }
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"]'))).toBe(
      'شما دسترسی لازم برای مشاهده این بخش را ندارید.',
    );
    expect(buttonNames()).toEqual([]);
  });

  it('says which part could not be read, each with its own retry', async () => {
    const { fixture, httpMock, root } = setUp();
    for (const url of [PROGRAMS_URL, CURRENT_URL, THIS_WEEK]) {
      httpMock.expectOne(url).flush(null, { status: 500, statusText: 'x' });
      await settled();
    }
    await fixture.whenStable();

    expect([...root.querySelectorAll('[role="alert"] .error-banner__message')].map(text)).toEqual([
      'شیفت فعلی بارگذاری نشد.',
      'فهرست برنامه‌ها بارگذاری نشد.',
      'شیفت‌های این هفته بارگذاری نشد.',
    ]);
  });
});
