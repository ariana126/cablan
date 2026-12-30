import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShiftRef } from '../../core/audit-log/audit-log-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { AppShiftDay } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ShiftDialogDriver, text } from '../shift-programs/testing/shift-dialog';
import { dayOf, segment, workday } from '../shift-programs/testing/shift-fixtures';
import { ShiftFilterDialog } from './shift-filter-dialog';

const DAY = 'روز';
const SHIFT = 'شیفت';
const NIGHT_16: AppShiftRef = { date: '1405/10/16', name: 'شب' };

/** The days request for one January 2027 date: 1405/10/16 is 2027-01-06. */
const daysUrl = (date: string) =>
  `/api/shift-calendar/days?from=2027-01-${date}&to=2027-01-${date}`;

const CLOSED_17 = dayOf('1405/10/17', [
  segment('تعطیل', [7, '06:00'], [7, '10:00'], true),
  segment('صبح', [7, '10:00'], [7, '18:00']),
  segment('تعطیل', [7, '18:00'], [8, '06:00'], true),
]);

describe('ShiftFilterDialog', () => {
  let dialog: ShiftDialogDriver;
  let fixture: ComponentFixture<ShiftFilterDialog>;
  const close = vi.fn();

  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 6, 9) }));

  afterEach(() => {
    vi.useRealTimers();
    dialog.httpMock.verify();
  });

  function open(shift?: AppShiftRef) {
    close.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideJalaliDateAdapter(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { shift } },
      ],
    });
    fixture = TestBed.createComponent(ShiftFilterDialog);
    dialog = new ShiftDialogDriver(fixture);
    dialog.tick();
  }

  /** Picks a day of the month on screen, and leaves its request open. */
  async function pickDay(day: string) {
    dialog.inputs(DAY)[0].click();
    dialog.tick();
    const calendars = document.querySelectorAll('mat-datepicker-content');
    [...calendars[calendars.length - 1].querySelectorAll<HTMLElement>('.mat-calendar-body-cell')]
      .find((cell) => text(cell) === day)!
      .click();
    dialog.tick();
  }

  async function answerDays(date: string, days: readonly AppShiftDay[]) {
    dialog.httpMock.expectOne(daysUrl(date)).flush(days);
    await fixture.whenStable();
  }

  async function openOn(shift: AppShiftRef, days: readonly AppShiftDay[]) {
    open(shift);
    await answerDays('06', days);
  }

  async function offered(): Promise<string[]> {
    const select = await dialog.select(SHIFT);
    await select.open();
    return Promise.all((await select.getOptions()).map((option) => option.getText()));
  }

  const chosen = async () => (await dialog.select(SHIFT)).getValueText();
  const apply = () => dialog.buttons('اعمال')[0];

  it('asks for the day first, and says so when applied without one', async () => {
    open();
    await fixture.whenStable();
    expect(await (await dialog.select(SHIFT)).isDisabled()).toBe(true);

    await dialog.click(apply());

    expect(dialog.errors()).toEqual(['روز را انتخاب کنید.']);
    expect(close).not.toHaveBeenCalled();
  });

  it('offers the picked day’s shifts and closes with the chosen one, its date in Latin digits', async () => {
    open();
    await pickDay('۱۶');
    await answerDays('06', [workday('1405/10/16', 6)]);
    expect(await offered()).toEqual(['صبح', 'شب']);

    await dialog.choose(SHIFT, 'شب');
    await dialog.click(apply());

    expect(close).toHaveBeenCalledExactlyOnceWith({ date: '1405/10/16', name: 'شب' });
  });

  it('asks for the shift when only a day is picked', async () => {
    open();
    await pickDay('۱۶');
    await answerDays('06', [workday('1405/10/16', 6)]);

    await dialog.click(apply());

    expect(dialog.errors()).toEqual(['شیفت را انتخاب کنید.']);
    expect(close).not.toHaveBeenCalled();
  });

  it('offers «تعطیل» once for a day with two gaps', async () => {
    open();
    await pickDay('۱۷');
    await answerDays('07', [CLOSED_17]);

    expect(await offered()).toEqual(['تعطیل', 'صبح']);
  });

  it('offers the shifts of both days that start on one date, in order', async () => {
    open();
    await pickDay('۱۶');
    await answerDays('06', [
      dayOf('1405/10/16', [segment('صبح', [6, '06:00'], [6, '14:00'])]),
      dayOf('1405/10/16', [
        segment('شیفت اضافه کاری', [6, '14:00'], [6, '20:00']),
        segment('صبح', [6, '20:00'], [7, '14:00']),
      ]),
    ]);

    expect(await offered()).toEqual(['صبح', 'شیفت اضافه کاری']);
  });

  it('can’t be applied while the day’s shifts are being read', async () => {
    open();
    await pickDay('۱۶');

    expect(dialog.root.querySelector('mat-progress-bar')).not.toBeNull();
    expect(apply().disabled).toBe(true);

    await answerDays('06', [workday('1405/10/16', 6)]);
    expect(dialog.root.querySelector('mat-progress-bar')).toBeNull();
    expect(apply().disabled).toBe(false);
  });

  it('says that a day has no shifts, and can’t be applied', async () => {
    open();
    await pickDay('۱');
    dialog.httpMock.expectOne('/api/shift-calendar/days?from=2026-12-22&to=2026-12-22').flush([]);
    await fixture.whenStable();

    expect(text(dialog.root.querySelector('[role="status"]'))).toBe(
      'برای این روز شیفتی تعریف نشده است. روز دیگری را انتخاب کنید.',
    );
    expect(apply().disabled).toBe(true);
  });

  it('shows a failed read, which can be tried again', async () => {
    open(NIGHT_16);
    dialog.httpMock
      .expectOne(daysUrl('06'))
      .flush({ title: 'x' }, { status: 503, statusText: 'x' });
    await fixture.whenStable();

    expect(dialog.alert()).toContain('شیفت‌ها بارگذاری نشد.');
    expect(apply().disabled).toBe(true);

    dialog.buttons('تلاش دوباره')[0].click();
    dialog.tick();
    // The button is gone with its banner, and focus would fall out of the dialog.
    expect(document.activeElement).toBe(dialog.inputs(DAY)[0]);
    await answerDays('06', [workday('1405/10/16', 6)]);

    expect(dialog.alert()).toBe('');
    expect(await chosen()).toBe('شب');
  });

  it('starts from the filter in use', async () => {
    await openOn(NIGHT_16, [workday('1405/10/16', 6)]);

    expect(dialog.inputs(DAY)[0].value).toBe('1405/10/16');
    expect(await chosen()).toBe('شب');

    await dialog.click(apply());
    expect(close).toHaveBeenCalledExactlyOnceWith(NIGHT_16);
  });

  it('keeps the chosen shift on another day that has it', async () => {
    await openOn(NIGHT_16, [workday('1405/10/16', 6)]);

    await pickDay('۱۵');
    await answerDays('05', [workday('1405/10/15', 5)]);
    await dialog.click(apply());

    expect(close).toHaveBeenCalledExactlyOnceWith({ date: '1405/10/15', name: 'شب' });
  });

  it('drops the chosen shift on a day without it, for good', async () => {
    await openOn(NIGHT_16, [workday('1405/10/16', 6)]);

    await pickDay('۱۷');
    await answerDays('07', [CLOSED_17]);
    expect(await chosen()).toBe('');

    await pickDay('۱۵');
    await answerDays('05', [workday('1405/10/15', 5)]);
    expect(await chosen()).toBe('');
    expect(dialog.errors()).toEqual([]);

    await dialog.click(apply());
    expect(close).not.toHaveBeenCalled();
  });

  it('ignores the late answer for a day no longer picked', async () => {
    open();
    await pickDay('۱۶');
    const late = dialog.httpMock.expectOne(daysUrl('06'));

    await pickDay('۱۷');
    expect(late.cancelled).toBe(true);
    await answerDays('07', [CLOSED_17]);

    expect(await offered()).toEqual(['تعطیل', 'صبح']);
  });
});
