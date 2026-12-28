import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import {
  OpeningObligationsDialog,
  OpeningObligationsDialogData,
} from './opening-obligations-dialog';

const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function render(send = vi.fn<OpeningObligationsDialogData['send']>(() => of(undefined))) {
  const close = vi.fn();
  const dialogRef = { close, disableClose: false };
  const changed = vi.fn();
  const data: OpeningObligationsDialogData = {
    title: 'ثبت تعهد اولیه',
    subtitle: 'حساب مشتری الکتریک پارس (02/1/002)',
    send,
    changed,
  };
  TestBed.configureTestingModule({
    providers: [
      provideJalaliDateAdapter(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: dialogRef },
    ],
  });
  const fixture = TestBed.createComponent(OpeningObligationsDialog);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;

  const groups = () => [...root.querySelectorAll<HTMLElement>('fieldset')];
  const button = (name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const field = (scope: Element, label: string) =>
    [...scope.querySelectorAll<HTMLElement>('mat-form-field')]
      .find((each) => text(each.querySelector('mat-label')).replace(/\s*\*$/, '') === label)
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? null;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const type = async (input: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
    input!.value = value;
    input!.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };

  return {
    fixture,
    root,
    send,
    close,
    dialogRef,
    changed,
    groups,
    button,
    field,
    type,
    total: () => text(root.querySelector('p[aria-live="polite"]')),
    alert: () => text(root.querySelector('[role="alert"]')),
    errors: () => [...root.querySelectorAll('mat-error')].map(text),
    /** A day is picked, never typed. */
    async pick(row: number, day: Date) {
      const dates = fixture.debugElement.queryAll(By.directive(JalaliDatetimeField));
      (dates[row].componentInstance as JalaliDatetimeField).field()().value.set(day);
      await fixture.whenStable();
    },
    async amount(row: number, value: string) {
      await type(field(groups()[row], 'مبلغ (ریال)'), value);
    },
    async addRow() {
      button('افزودن ردیف')!.click();
      await fixture.whenStable();
    },
    async submit() {
      button('ثبت')!.click();
      await settle();
    },
  };
}

const refusal = (type: string, status: number) =>
  vi.fn<OpeningObligationsDialogData['send']>(() =>
    throwError(
      () =>
        new HttpErrorResponse({
          status,
          error: { type: `https://my-api-doc.dev/problems/${type}`, title: type, status },
        }),
    ),
  );

async function filled(send?: Parameters<typeof render>[0]) {
  const sut = render(send);
  await sut.amount(0, '4,000,000');
  await sut.pick(0, new Date(2027, 0, 5));
  await sut.type(sut.field(sut.root, 'دلیل'), ' بابت حساب قبلی ');
  return sut;
}

describe('OpeningObligationsDialog', () => {
  it('opens with one row, «ردیف 1», which has no remove button', () => {
    const { root, groups, field, total } = render();

    expect(text(root.querySelector('app-dialog-head h2'))).toBe('ثبت تعهد اولیه');
    expect(groups().map((group) => text(group.querySelector('legend')))).toEqual(['ردیف 1']);
    expect(field(groups()[0], 'مبلغ (ریال)')).not.toBeNull();
    expect(field(groups()[0], 'سررسید')).not.toBeNull();
    expect(groups()[0].querySelector('button[aria-label^="حذف"]')).toBeNull();
    expect(total()).toBe('جمع: ۰ ریال');
  });

  it('adds rows, removes each after the first, and sums them as they are typed', async () => {
    const { groups, addRow, amount, button, total } = render();

    await addRow();
    await amount(0, '4000000');
    await amount(1, '6,000,000');
    expect(total()).toBe('جمع: ۱۰٬۰۰۰٬۰۰۰ ریال');

    expect(button('حذف ردیف 1')).toBeUndefined();
    button('حذف ردیف 2')!.click();
    TestBed.inject(ApplicationRef).tick();

    expect(groups()).toHaveLength(1);
    expect(total()).toBe('جمع: ۴٬۰۰۰٬۰۰۰ ریال');
  });

  it('sends every row as an amount and an ISO day with the reason, and closes', async () => {
    const sut = await filled();
    await sut.addRow();
    await sut.amount(1, '۶۰۰۰۰۰۰');
    await sut.pick(1, new Date(2027, 1, 4));

    await sut.submit();

    expect(sut.send).toHaveBeenCalledWith(
      [
        { amount: 4000000, dueDate: '2027-01-05' },
        { amount: 6000000, dueDate: '2027-02-04' },
      ],
      'بابت حساب قبلی',
    );
    expect(sut.close).toHaveBeenCalledWith(true);
  });

  it('says what a row and the reason lack, and sends nothing', async () => {
    const sut = render();

    await sut.submit();

    expect(sut.errors()).toEqual([
      'مبلغ را وارد کنید.',
      'سررسید را انتخاب کنید.',
      'دلیل را بنویسید.',
    ]);
    expect(sut.send).not.toHaveBeenCalled();
  });

  it('refuses an amount of 0 under its field', async () => {
    const sut = await filled();
    await sut.amount(0, '0');

    await sut.submit();

    expect(sut.errors()).toEqual(['مبلغ باید بیشتر از صفر باشد.']);
    expect(sut.send).not.toHaveBeenCalled();
  });

  it('removes the middle of three rows, and sends the other two as they were typed', async () => {
    const sut = await filled();
    await sut.addRow();
    await sut.addRow();
    await sut.amount(1, '6000000');
    await sut.pick(1, new Date(2027, 1, 4));
    await sut.amount(2, '7000000');
    await sut.pick(2, new Date(2027, 2, 6));

    sut.button('حذف ردیف 2')!.click();
    await sut.fixture.whenStable();
    expect(sut.groups().map((group) => sut.field(group, 'مبلغ (ریال)')!.value)).toEqual([
      '۴٬۰۰۰٬۰۰۰',
      '۷٬۰۰۰٬۰۰۰',
    ]);
    await sut.submit();

    expect(sut.send).toHaveBeenCalledWith(
      [
        { amount: 4000000, dueDate: '2027-01-05' },
        { amount: 7000000, dueDate: '2027-03-06' },
      ],
      'بابت حساب قبلی',
    );
  });

  it('cannot be closed while it is sent, and can again once refused', async () => {
    const answer = new Subject<void>();
    const sut = await filled(vi.fn<OpeningObligationsDialogData['send']>(() => answer));
    const closers = () => [
      sut.root.querySelector<HTMLButtonElement>('app-dialog-head button')!,
      sut.button('انصراف')!,
    ];

    await sut.submit();
    await sut.fixture.whenStable().catch(() => undefined);

    expect(sut.dialogRef.disableClose).toBe(true);
    expect(closers().map((button) => button.disabled)).toEqual([true, true]);

    answer.error(new HttpErrorResponse({ status: 0 }));
    await new Promise((resolve) => setTimeout(resolve));
    await sut.fixture.whenStable();

    expect(sut.dialogRef.disableClose).toBe(false);
    expect(closers().map((button) => button.disabled)).toEqual([false, false]);
  });

  it('shows a refusal in its alert and stays open', async () => {
    const sut = await filled(refusal('opening-obligation-amount-zero', 400));

    await sut.submit();

    expect(sut.alert()).toBe('مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.');
    expect(sut.close).not.toHaveBeenCalled();
    expect(sut.changed).not.toHaveBeenCalled();
    expect(sut.button('ثبت')!.disabled).toBe(false);
  });

  it('has the page read again, and sends no more, once someone else wrote the account', async () => {
    const sut = await filled(refusal('customer-account-changed', 409));

    await sut.submit();

    expect(sut.changed).toHaveBeenCalled();
    expect(sut.button('ثبت')!.disabled).toBe(true);
  });
});
