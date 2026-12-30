import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatRadioGroupHarness } from '@angular/material/radio/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import {
  AppCurrentShift,
  AppShiftDay,
  AppShiftProgram,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ShiftProgramDialog } from './shift-program-dialog';
import { ShiftDialogDriver } from './testing/shift-dialog';
import { CURRENT, REPAIRS, tehran, WEEKLY, workday } from './testing/shift-fixtures';

const ONCE = 'فقط همین یک بار؛ بعد برنامه تکرارشونده قبلی ادامه پیدا کند';
const UNTIL_NEXT = 'تکرار شود تا برنامه بعدی';
const START = 'شروع: از پایان شیفت';
const DAYS = [workday('1405/10/15', 5), workday('1405/10/16', 6), workday('1405/10/17', 7)];
/** From the day before the current shift began, sixty-two dates in all. */
const DAYS_URL = '/api/shift-calendar/days?from=2027-01-05&to=2027-03-07';

describe('ShiftProgramDialog', () => {
  let dialog: ShiftDialogDriver;
  let radios: () => Promise<MatRadioGroupHarness>;
  const close = vi.fn();

  function open(program?: AppShiftProgram) {
    close.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideJalaliDateAdapter(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: program ? { program } : {} },
      ],
    });
    const fixture = TestBed.createComponent(ShiftProgramDialog);
    dialog = new ShiftDialogDriver(fixture);
    radios = () => TestbedHarnessEnvironment.loader(fixture).getHarness(MatRadioGroupHarness);
    dialog.tick();
    return fixture;
  }

  /** Opens it with its start options read. */
  async function render({
    program,
    current = CURRENT,
    days = DAYS,
  }: {
    program?: AppShiftProgram;
    current?: AppCurrentShift | null;
    days?: AppShiftDay[];
  } = {}) {
    const fixture = open(program);
    dialog.httpMock.expectOne('/api/shift-calendar/current').flush(current);
    if (current !== null) {
      dialog.httpMock
        .expectOne(DAYS_URL + (program ? `&withoutProgramId=${program.id}` : ''))
        .flush(days);
    }
    await fixture.whenStable();
  }

  async function startOptions(): Promise<string[]> {
    const select = await dialog.select(START);
    await select.open();
    return Promise.all((await select.getOptions()).map((option) => option.getText()));
  }

  afterEach(() => dialog.httpMock.verify());

  it('offers the end of the current shift and of every later one as a start', async () => {
    await render();

    expect(await startOptions()).toEqual([
      'شب ۱۴۰۵/۱۰/۱۶ (پایان: ۱۴۰۵/۱۰/۱۷ ۰۶:۰۰)',
      'صبح ۱۴۰۵/۱۰/۱۷ (پایان: ۱۴۰۵/۱۰/۱۷ ۱۸:۰۰)',
      'شب ۱۴۰۵/۱۰/۱۷ (پایان: ۱۴۰۵/۱۰/۱۸ ۰۶:۰۰)',
    ]);
  });

  it('keeps the start and «ثبت» closed until the options are read', async () => {
    const fixture = open();

    expect(await (await dialogSelectWithoutWaiting()).disabled).toBe(true);
    expect(dialog.buttons('ثبت')[0].disabled).toBe(true);

    dialog.httpMock.expectOne('/api/shift-calendar/current').flush(CURRENT);
    dialog.httpMock.expectOne(DAYS_URL).flush(DAYS);
    await fixture.whenStable();
    expect(await (await dialog.select(START)).isDisabled()).toBe(false);
    expect(dialog.buttons('ثبت')[0].disabled).toBe(false);
  });

  /** A harness would wait for the request the spec is holding open. */
  async function dialogSelectWithoutWaiting() {
    const field = [...dialog.root.querySelectorAll('mat-form-field')].find((candidate) =>
      candidate.textContent?.includes(START),
    )!;
    return {
      disabled: field.querySelector('mat-select')!.getAttribute('aria-disabled') === 'true',
    };
  }

  it('says so when the options can’t be read, and reads them again', async () => {
    const fixture = open();
    dialog.httpMock
      .expectOne('/api/shift-calendar/current')
      .flush(null, { status: 500, statusText: 'x' });
    await fixture.whenStable();

    expect(dialog.alert()).toContain('شیفت‌های آینده بارگذاری نشد.');
    expect(dialog.buttons('ثبت')[0].disabled).toBe(true);

    dialog.buttons('تلاش دوباره')[0].click();
    dialog.tick();
    dialog.httpMock.expectOne('/api/shift-calendar/current').flush(CURRENT);
    dialog.httpMock.expectOne(DAYS_URL).flush(DAYS);
    await fixture.whenStable();
    expect(dialog.alert()).toBe('');
  });

  it('asks for a date and time instead while no shift is running', async () => {
    await render({ current: null });

    expect(dialog.inputs('شروع')).toHaveLength(1);
    expect(dialog.inputs('ساعت آغاز')).toHaveLength(1);
    expect(dialog.root.textContent).not.toContain(START);

    await dialog.click(dialog.buttons('ثبت')[0]);
    expect(dialog.errors()).toContain('شروع برنامه را انتخاب کنید.');
  });

  it('starts a new program with no shift in any day', async () => {
    await render();

    expect(dialog.dayNames()).toEqual([
      'روز ۱',
      'روز ۲',
      'روز ۳',
      'روز ۴',
      'روز ۵',
      'روز ۶',
      'روز ۷',
    ]);
    expect(dialog.buttons('حذف شیفت')).toHaveLength(0);
  });

  it('redraws the days as their number is typed, and keeps what a smaller one hid', async () => {
    await render();
    const cycleDays = dialog.inputs('تعداد روزهای دوره')[0];
    await dialog.click(dialog.buttons('افزودن شیفت', dialog.day('روز ۲'))[0]);

    await dialog.type(cycleDays, '1');
    expect(dialog.dayNames()).toEqual(['روز ۱']);

    // Emptied on the way to another number: the days stay as they were.
    await dialog.type(cycleDays, '');
    expect(dialog.dayNames()).toEqual(['روز ۱']);

    await dialog.type(cycleDays, '10');
    expect(dialog.dayNames()).toHaveLength(10);
    expect(dialog.buttons('حذف شیفت', dialog.day('روز ۲'))).toHaveLength(1);
  });

  it('tells the date each cycle day first falls on, once the start is chosen', async () => {
    await render();
    expect(dialog.root.textContent).not.toContain('اولین بار');

    await dialog.choose(START, 'شب ۱۴۰۵/۱۰/۱۶ (پایان: ۱۴۰۵/۱۰/۱۷ ۰۶:۰۰)');

    expect(dialog.day('روز ۱').textContent).toContain('اولین بار: پنج‌شنبه ۱۴۰۵/۱۰/۱۷');
    expect(dialog.day('روز ۳').textContent).toContain('اولین بار: شنبه ۱۴۰۵/۱۰/۱۹');
  });

  it('reveals a text field for «نام دلخواه» alone', async () => {
    await render();
    await dialog.click(dialog.buttons('افزودن شیفت')[0]);
    expect(dialog.inputs('نام دلخواه')).toHaveLength(0);

    await dialog.choose('نام شیفت', 'نام دلخواه');
    expect(dialog.inputs('نام دلخواه')).toHaveLength(1);

    await dialog.choose('نام شیفت', 'صبح');
    expect(dialog.inputs('نام دلخواه')).toHaveLength(0);
  });

  it('defines the program from what was filled in, its rows in the order they were added', async () => {
    await render();

    await dialog.type(dialog.inputs('نام برنامه')[0], ' روز اضافه کاری ');
    await dialog.choose(START, 'شب ۱۴۰۵/۱۰/۱۶ (پایان: ۱۴۰۵/۱۰/۱۷ ۰۶:۰۰)');
    await (await radios()).checkRadioButton({ label: ONCE });
    // A row in a day the final cycle doesn't have is neither checked nor sent.
    await dialog.click(dialog.buttons('افزودن شیفت', dialog.day('روز ۵'))[0]);
    await dialog.type(dialog.inputs('تعداد روزهای دوره')[0], '2');
    const first = dialog.day('روز ۱');
    await dialog.click(dialog.buttons('افزودن شیفت', first)[0]);
    await dialog.choose('نام شیفت', 'نام دلخواه', 0);
    await dialog.type(dialog.inputs('نام دلخواه', first)[0], 'شیفت اضافه کاری');
    await dialog.type(dialog.inputs('از', first)[0], '18:00');
    await dialog.type(dialog.inputs('تا', first)[0], '22:00');
    await dialog.click(dialog.buttons('افزودن شیفت', first)[0]);
    await dialog.choose('نام شیفت', 'صبح', 1);
    await dialog.type(dialog.inputs('از', first)[1], '06:00');
    await dialog.type(dialog.inputs('تا', first)[1], '12:00');
    dialog.submit();

    expect(await dialog.answer('POST', '/api/shift-programs', 201, { id: 'new' })).toEqual({
      name: 'روز اضافه کاری',
      kind: 'one_time',
      startsAt: tehran(7, '06:00'),
      cycleDays: 2,
      days: [
        {
          shifts: [
            { name: 'شیفت اضافه کاری', from: '18:00', to: '22:00' },
            { name: 'صبح', from: '06:00', to: '12:00' },
          ],
        },
        { shifts: [] },
      ],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('says what is missing and sends nothing', async () => {
    await render();

    await dialog.type(dialog.inputs('تعداد روزهای دوره')[0], '0');
    await dialog.click(dialog.buttons('ثبت')[0]);

    expect(dialog.errors()).toEqual([
      'نام برنامه را وارد کنید.',
      'شروع برنامه را انتخاب کنید.',
      'تعداد روزهای دوره عددی از ۱ تا ۳۶۶ است.',
    ]);
  });

  it('refuses a shift that ends when it starts, unless it is the whole day from the chosen start', async () => {
    const sameHour = 'ساعت پایان نباید با ساعت شروع یکی باشد.';
    await render();
    await dialog.click(dialog.buttons('افزودن شیفت')[0]);
    await dialog.type(dialog.inputs('از')[0], '18:00');
    await dialog.type(dialog.inputs('تا')[0], '18:00');

    // No start is chosen, so which hour opens the day isn't known.
    await dialog.click(dialog.buttons('ثبت')[0]);
    expect(dialog.errors()).not.toContain(sameHour);

    await dialog.choose(START, 'شب ۱۴۰۵/۱۰/۱۶ (پایان: ۱۴۰۵/۱۰/۱۷ ۰۶:۰۰)');
    expect(dialog.errors()).toContain(sameHour);

    await dialog.choose(START, 'صبح ۱۴۰۵/۱۰/۱۷ (پایان: ۱۴۰۵/۱۰/۱۷ ۱۸:۰۰)');
    expect(dialog.errors()).not.toContain(sameHour);
  });

  it('refuses a shift that ends when it starts by the date and time picked for the first program', async () => {
    await render({ program: { ...WEEKLY, status: 'not_started' }, current: null });

    await dialog.type(dialog.inputs('تا')[0], '06:00');
    await dialog.type(dialog.inputs('تا')[1], '18:00');
    await dialog.click(dialog.buttons('ثبت')[0]);

    expect(dialog.errors()).toEqual(['ساعت پایان نباید با ساعت شروع یکی باشد.']);
  });

  it('opens an edit on the program as it is, its own start chosen', async () => {
    await render({ program: { ...REPAIRS, startsAt: tehran(8, '06:00') } });

    expect(dialog.inputs('نام برنامه')[0].value).toBe('برنامه تعمیرات سالانه');
    expect(dialog.inputs('تعداد روزهای دوره')[0].value).toBe('2');
    expect(await (await dialog.select(START)).getValueText()).toBe(
      'شب ۱۴۰۵/۱۰/۱۷ (پایان: ۱۴۰۵/۱۰/۱۸ ۰۶:۰۰)',
    );
    expect(dialog.inputs('از', dialog.day('روز ۱')).map((input) => input.value)).toEqual([
      '۰۶:۰۰',
      '۱۴:۰۰',
    ]);
    expect(dialog.inputs('نام دلخواه').map((input) => input.value)).toEqual(['شیفت اضافه کاری']);
    const [once, untilNext] = await (await radios()).getRadioButtons();
    expect([await once.isChecked(), await untilNext.isChecked()]).toEqual([true, false]);
    expect(await once.getLabelText()).toBe(ONCE);
    expect(await untilNext.getLabelText()).toBe(UNTIL_NEXT);
  });

  it('sends an edit whole', async () => {
    await render({ program: REPAIRS });

    await dialog.click(dialog.buttons('حذف شیفت')[1]);
    await dialog.type(dialog.inputs('تا')[0], '10:00');
    dialog.submit();

    expect(await dialog.answer('PUT', '/api/shift-programs/repairs')).toEqual({
      name: 'برنامه تعمیرات سالانه',
      kind: 'one_time',
      startsAt: tehran(8, '06:00'),
      cycleDays: 2,
      days: [{ shifts: [{ name: 'صبح', from: '06:00', to: '10:00' }] }, { shifts: [] }],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('still shows a start that no offered shift ends at', async () => {
    await render({ program: { ...REPAIRS, startsAt: tehran(31, '09:00') } });

    expect(await (await dialog.select(START)).getValueText()).toBe('شروع فعلی (۱۴۰۵/۱۱/۱۱ ۰۹:۰۰)');
  });

  it('edits the first program’s start as a date and time, on Tehran’s clock', async () => {
    await render({ program: { ...WEEKLY, status: 'not_started' }, current: null });

    expect(dialog.inputs('ساعت آغاز')[0].value).toBe('06:00');
    dialog.submit();

    expect(await dialog.answer('PUT', '/api/shift-programs/weekly')).toMatchObject({
      startsAt: tehran(2, '06:00'),
    });
  });

  it.each([
    [
      409,
      { type: PROBLEM.shiftProgramStartsTooEarly },
      'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود.',
    ],
    [
      400,
      { type: PROBLEM.shiftsOverlap, dayIndex: 1, first: 'صبح', second: 'عصر' },
      'شیفت های «صبح» و «عصر» روز ۱ روی هم افتاده اند.',
    ],
    [
      400,
      { type: PROBLEM.shiftOutsideDay, dayIndex: 1, shift: 'شب' },
      'شیفت «شب» از پایان روز می گذرد.',
    ],
    [
      409,
      { type: PROBLEM.shiftProgramAlreadyStarted },
      'برنامه ای که شروع شده قابل ویرایش یا لغو نیست.',
    ],
    [403, {}, 'شما اجازهٔ انجام این عملیات را ندارید.'],
  ])('shows a refused save (%i) in its alert and stays open', async (status, problem, message) => {
    await render({ program: REPAIRS });

    dialog.submit();
    await dialog.answer('PUT', '/api/shift-programs/repairs', status, problem);

    expect(dialog.alert()).toBe(message);
    expect(close).not.toHaveBeenCalled();
  });
});
