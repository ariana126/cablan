import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { AppShiftDay } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ShiftDayCorrectionDialog } from './shift-day-correction-dialog';
import { ShiftDialogDriver, text } from './testing/shift-dialog';
import { dayOf, segment, tehran } from './testing/shift-fixtures';

const URL = '/api/shift-calendar/days/2027-01-06';

/** 1405/10/16: a morning, an explicit «تعطیل», a named shift, and the gap the program left. */
const DAY = dayOf('1405/10/16', [
  segment('صبح', [6, '06:00'], [6, '12:00']),
  segment('تعطیل', [6, '12:00'], [6, '18:00']),
  segment('شیفت اضافه کاری', [6, '18:00'], [6, '22:00']),
  segment('تعطیل', [6, '22:00'], [7, '06:00'], true),
]);

describe('ShiftDayCorrectionDialog', () => {
  let dialog: ShiftDialogDriver;
  const close = vi.fn();

  async function render(day: AppShiftDay = DAY) {
    close.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { day } },
      ],
    });
    const fixture = TestBed.createComponent(ShiftDayCorrectionDialog);
    await fixture.whenStable();
    dialog = new ShiftDialogDriver(fixture);
  }

  afterEach(() => dialog.httpMock.verify());

  it('names the day and when it runs', async () => {
    await render();

    expect(text(dialog.root.querySelector('.dialog-head__subtitle'))).toBe(
      'چهارشنبه ۱۴۰۵/۱۰/۱۶، ۰۶:۰۰ تا ۰۶:۰۰',
    );
  });

  it('opens on the day’s shifts, an explicit «تعطیل» among them, and no row for a gap', async () => {
    await render();

    expect(dialog.inputs('از').map((input) => input.value)).toEqual(['۰۶:۰۰', '۱۲:۰۰', '۱۸:۰۰']);
    expect(dialog.inputs('تا').map((input) => input.value)).toEqual(['۱۲:۰۰', '۱۸:۰۰', '۲۲:۰۰']);
    expect(await (await dialog.select('نام شیفت', 0)).getValueText()).toBe('صبح');
    expect(await (await dialog.select('نام شیفت', 1)).getValueText()).toBe('تعطیل');
    expect(await (await dialog.select('نام شیفت', 2)).getValueText()).toBe('نام دلخواه');
    expect(dialog.inputs('نام دلخواه').map((input) => input.value)).toEqual(['شیفت اضافه کاری']);
    expect(dialog.root.querySelector('[role="group"]')).toBeNull();
  });

  it('sends the shifts as they stand, with the start of the day meant', async () => {
    await render();

    await dialog.click(dialog.buttons('حذف شیفت')[2]);
    await dialog.click(dialog.buttons('افزودن شیفت')[0]);
    await dialog.choose('نام شیفت', 'شب', 2);
    await dialog.type(dialog.inputs('از')[2], '18:00');
    await dialog.type(dialog.inputs('تا')[2], '06:00');
    dialog.submit();

    expect(await dialog.answer('PUT', URL)).toEqual({
      startsAt: tehran(6, '06:00'),
      shifts: [
        { name: 'صبح', from: '06:00', to: '12:00' },
        { name: 'تعطیل', from: '12:00', to: '18:00' },
        { name: 'شب', from: '18:00', to: '06:00' },
      ],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('drops the first of several rows, and each row left keeps its own values', async () => {
    await render();

    await dialog.click(dialog.buttons('حذف شیفت')[0]);

    expect(await (await dialog.select('نام شیفت', 0)).getValueText()).toBe('تعطیل');
    expect(await (await dialog.select('نام شیفت', 1)).getValueText()).toBe('نام دلخواه');
    expect(dialog.inputs('نام دلخواه').map((input) => input.value)).toEqual(['شیفت اضافه کاری']);
    expect(dialog.inputs('از').map((input) => input.value)).toEqual(['۱۲:۰۰', '۱۸:۰۰']);
    expect(dialog.inputs('تا').map((input) => input.value)).toEqual(['۱۸:۰۰', '۲۲:۰۰']);

    dialog.submit();
    expect(await dialog.answer('PUT', URL)).toEqual({
      startsAt: tehran(6, '06:00'),
      shifts: [
        { name: 'تعطیل', from: '12:00', to: '18:00' },
        { name: 'شیفت اضافه کاری', from: '18:00', to: '22:00' },
      ],
    });
  });

  it('sends the second shift day of a date by its own start', async () => {
    await render(dayOf('1405/10/16', [segment('شب', [6, '18:00'], [7, '06:00'])]));

    dialog.submit();

    expect(await dialog.answer('PUT', URL)).toEqual({
      startsAt: tehran(6, '18:00'),
      shifts: [{ name: 'شب', from: '18:00', to: '06:00' }],
    });
  });

  it('may leave the day without a shift', async () => {
    await render(dayOf('1405/10/16', [segment('شب', [6, '18:00'], [7, '06:00'])]));

    await dialog.click(dialog.buttons('حذف شیفت')[0]);
    expect(dialog.root.textContent).toContain('بدون شیفت؛ همه روز تعطیل است.');
    dialog.submit();

    expect(await dialog.answer('PUT', URL)).toEqual({ startsAt: tehran(6, '18:00'), shifts: [] });
  });

  it('says under each field what a new row lacks, and sends nothing', async () => {
    await render(dayOf('1405/10/16', [segment('تعطیل', [6, '06:00'], [7, '06:00'], true)]));

    await dialog.click(dialog.buttons('افزودن شیفت')[0]);
    await dialog.type(dialog.inputs('تا')[0], '25:00');
    await dialog.click(dialog.buttons('ثبت')[0]);

    expect(dialog.errors()).toEqual([
      'نام شیفت را انتخاب کنید.',
      'ساعت شروع را وارد کنید.',
      'ساعت را به شکل ۰۶:۰۰ وارد کنید.',
    ]);
  });

  it('refuses under «تا» a shift that ends when it starts', async () => {
    await render();

    await dialog.type(dialog.inputs('تا')[1], '12:00');
    await dialog.click(dialog.buttons('ثبت')[0]);

    expect(dialog.errors()).toEqual(['ساعت پایان نباید با ساعت شروع یکی باشد.']);
    expect(text(dialog.inputs('تا')[1].closest('mat-form-field')!.querySelector('mat-error'))).toBe(
      'ساعت پایان نباید با ساعت شروع یکی باشد.',
    );
  });

  // The second day of a cut date starts at 18:00, so only 18:00 to 18:00 is its whole day.
  it('takes a shift of the whole day, from the day’s own start to the same hour', async () => {
    await render(dayOf('1405/10/16', [segment('شب', [6, '18:00'], [7, '18:00'])]));

    await dialog.type(dialog.inputs('از')[0], '06:00');
    await dialog.type(dialog.inputs('تا')[0], '6:00');
    await dialog.click(dialog.buttons('ثبت')[0]);
    expect(dialog.errors()).toEqual(['ساعت پایان نباید با ساعت شروع یکی باشد.']);

    await dialog.type(dialog.inputs('از')[0], '18:00');
    await dialog.type(dialog.inputs('تا')[0], '۱۸:۰۰');
    dialog.submit();
    expect(await dialog.answer('PUT', URL)).toEqual({
      startsAt: tehran(6, '18:00'),
      shifts: [{ name: 'شب', from: '18:00', to: '18:00' }],
    });
  });

  it('takes a time typed on a Persian keyboard, or without its first zero', async () => {
    await render(dayOf('1405/10/16', [segment('صبح', [6, '06:00'], [7, '06:00'])]));

    await dialog.type(dialog.inputs('از')[0], '۶:۰۰');
    await dialog.type(dialog.inputs('تا')[0], '۱۴:۳۰');
    dialog.submit();

    expect(await dialog.answer('PUT', URL)).toMatchObject({
      shifts: [{ name: 'صبح', from: '06:00', to: '14:30' }],
    });
  });

  it('shows the refusal in its alert, stays open, and can be sent again', async () => {
    await render();

    dialog.submit();
    await dialog.answer('PUT', URL, 409, { type: PROBLEM.currentShiftCannotBeCorrected });
    expect(dialog.alert()).toBe('شیفت در جریان تا پایان آن قابل اصلاح نیست.');
    expect(close).not.toHaveBeenCalled();

    dialog.submit();
    await dialog.answer('PUT', URL);
    expect(close).toHaveBeenCalledWith(true);
  });
});
