import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AppReturnPart, AppReturnProposal } from '../../core/finance/return-part';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { ReturnDecisionDialog, ReturnDecisionDialogData } from './return-decision-dialog';
import { UNDECIDED_RETURN } from './testing/return-part';

const TITLE = 'تعیین تکلیف مرجوعی 7811 فاکتور 10412';
const SECOND = 'کسر از قسط 2 فاکتور 10412';
const FIRST = 'کسر از قسط 1 فاکتور 10412';
const FORECAST_AMOUNT = 'مبلغ پیش‌بینی (ریال)';

const refusal = (type: string, status: number) =>
  throwError(
    () =>
      new HttpErrorResponse({
        status,
        error: { type: `https://my-api-doc.dev/problems/${type}`, title: type, status },
      }),
  );

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function render(
  proposal: Partial<AppReturnProposal> = {},
  send = vi.fn((): Observable<void> => of(undefined)),
) {
  const close = vi.fn();
  const changed = vi.fn();
  const part: AppReturnPart = {
    ...UNDECIDED_RETURN,
    proposal: { ...UNDECIDED_RETURN.proposal!, ...proposal },
  };
  const data: ReturnDecisionDialogData = {
    title: TITLE,
    subtitle: 'حساب مشتری الکتریک پارس (02/1/002)',
    part,
    send,
    changed,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      provideJalaliDateAdapter(),
    ],
  });
  const fixture = TestBed.createComponent(ReturnDecisionDialog);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;
  const reduction = (label: string) =>
    root.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  const field = (label: string) =>
    [...root.querySelectorAll('mat-form-field')]
      .find((each) => text(each.querySelector('mat-label')) === label)
      ?.querySelector('input') ?? null;
  const type = async (input: HTMLInputElement | null, value: string) => {
    input!.value = value;
    input!.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submitButton = () => root.querySelector<HTMLButtonElement>('button[type="submit"]')!;

  return {
    root,
    send,
    close,
    changed,
    reduction,
    field,
    submitButton,
    checkbox: () => root.querySelector<HTMLInputElement>('mat-checkbox input'),
    facts: () => {
      const values = [...root.querySelectorAll('dl dd')].map(text);
      return [...root.querySelectorAll('dl dt')].map((term, index) => [text(term), values[index]]);
    },
    errors: () => [...root.querySelectorAll('mat-error')].map(text),
    alert: () => text(root.querySelector('[role="alert"]')),
    type,
    async askForForecast() {
      root.querySelector<HTMLInputElement>('mat-checkbox input')!.click();
      await fixture.whenStable();
    },
    /** The calendar writes what it reads as this day; typed here for want of a layout. */
    pickDate: (jalaliDay: string) => type(field('تاریخ پیش‌بینی'), jalaliDay),
    async submit() {
      submitButton().click();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    },
  };
}

describe('ReturnDecisionDialog', () => {
  it('is titled as its button, and states what the return comes to', () => {
    const { root, facts } = render();

    expect(text(root.querySelector('app-dialog-head h2'))).toBe(TITLE);
    expect(facts()).toEqual([
      ['مبلغ مرجوعی (ریال)', '۲۰٬۰۰۰٬۰۰۰'],
      ['جمع کسر (ریال)', '۱۴٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰'],
      ['به اعتبار مشتری (ریال)', '۶٬۰۰۰٬۰۰۰'],
    ]);
  });

  it('lists every obligation still owing in the order proposed, each with its reduction', () => {
    const { root, reduction } = render();

    expect(root.querySelectorAll('table')).toHaveLength(1);
    expect([...root.querySelectorAll('thead th')].map(text)).toEqual([
      'تعهد',
      'سررسید',
      'باقی‌مانده',
      'کسر',
    ]);
    expect(
      [...root.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].slice(0, 3).map(text),
      ),
    ).toEqual([
      ['قسط 2 فاکتور 10412', '۱۴۰۵/۱۲/۰۱', '۷٬۰۰۰٬۰۰۰'],
      ['قسط 1 فاکتور 10412', '۱۴۰۵/۱۱/۰۱', '۷٬۰۰۰٬۰۰۰'],
    ]);
    expect(reduction(SECOND)?.value).toBe('۷٬۰۰۰٬۰۰۰');
    expect(reduction(FIRST)?.value).toBe('۷٬۰۰۰٬۰۰۰');
  });

  it('spreads the reduction as typed, leaving a row of 0 or nothing out', async () => {
    const [second, first] = UNDECIDED_RETURN.proposal!.rows;
    const { reduction, type, facts, submit, send, close } = render({
      reduction: 7000000,
      credit: 13000000,
      rows: [second, { ...first, amount: 0 }],
    });
    expect(reduction(FIRST)?.value).toBe('۰');

    await type(reduction(SECOND), '');
    expect(facts()[1][1]).toBe('۰ از ۷٬۰۰۰٬۰۰۰');
    await type(reduction(FIRST), '7,000,000');
    expect(facts()[1][1]).toBe('۷٬۰۰۰٬۰۰۰ از ۷٬۰۰۰٬۰۰۰');
    await submit();

    expect(send).toHaveBeenCalledWith({
      partReference: 'ret-7811-1',
      expectedAmount: 20000000,
      rows: [{ obligationId: 'o-1', amount: 7000000 }],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sends nothing while the reductions don’t add up to what is due, saying what is', async () => {
    const { reduction, type, submit, send, alert } = render();

    await type(reduction(FIRST), '6000000');
    expect(alert()).toBe('');
    await submit();

    expect(alert()).toBe('جمع کسر از تعهدات باید ۱۴٬۰۰۰٬۰۰۰ ریال باشد.');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes no more off an obligation than it still owes', async () => {
    const { reduction, type, submit, send, errors } = render();

    await type(reduction(FIRST), '8000000');
    await type(reduction(SECOND), '6000000');
    await submit();

    expect(errors()).toEqual(['مبلغ بیش از باقی‌مانده این تعهد است.']);
    expect(send).not.toHaveBeenCalled();
  });

  it('says all of it goes to credit, with no table, when nothing is owing', async () => {
    const { root, facts, submit, send } = render({ reduction: 0, credit: 20000000, rows: [] });

    expect(root.querySelector('table')).toBeNull();
    expect(text(root)).toContain(
      'از تعهدات این فاکتور چیزی باقی نمانده است؛ همه مبلغ مرجوعی اعتبار مشتری می‌شود.',
    );
    expect(facts()).toEqual([
      ['مبلغ مرجوعی (ریال)', '۲۰٬۰۰۰٬۰۰۰'],
      ['به اعتبار مشتری (ریال)', '۲۰٬۰۰۰٬۰۰۰'],
    ]);
    await submit();
    expect(send).toHaveBeenCalledWith({
      partReference: 'ret-7811-1',
      expectedAmount: 20000000,
      rows: [],
    });
  });

  describe('goods back into forecast', () => {
    it('is not offered where the goods can’t go back', () => {
      const { checkbox, field } = render({ mayForecast: false, proformaVersion: null });

      expect(checkbox()).toBeNull();
      expect(field(FORECAST_AMOUNT)).toBeNull();
    });

    it('starts unticked, and asks for the amount — all of it at first — and a day once ticked', async () => {
      const { root, checkbox, field, askForForecast } = render();

      expect(text(root.querySelector('mat-checkbox'))).toBe(
        'کالا دوباره فروخته می‌شود؛ به پیش‌بینی برگردد',
      );
      expect(checkbox()?.checked).toBe(false);
      expect(field(FORECAST_AMOUNT)).toBeNull();
      await askForForecast();

      expect(field(FORECAST_AMOUNT)?.value).toBe('۲۰٬۰۰۰٬۰۰۰');
      expect(field('تاریخ پیش‌بینی')?.value).toBe('');
    });

    it('sends the amount and the day with the pro-forma’s version', async () => {
      const { field, askForForecast, type, pickDate, submit, send } = render();

      await askForForecast();
      await type(field(FORECAST_AMOUNT), '5000000');
      await pickDate('1405/10/20');
      await submit();

      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          forecast: { amount: 5000000, date: '2027-01-10', expectedProformaVersion: 9 },
        }),
      );
    });

    it.each([
      ['0', 'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.'],
      ['20000001', 'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.'],
      ['', 'مبلغ را وارد کنید.'],
    ])('refuses an amount of «%s»', async (typed, message) => {
      const { field, askForForecast, type, pickDate, submit, send, errors } = render();

      await askForForecast();
      await type(field(FORECAST_AMOUNT), typed);
      await pickDate('1405/10/20');
      await submit();

      expect(errors()).toEqual([message]);
      expect(send).not.toHaveBeenCalled();
    });

    it('asks for a day, none before the return’s own', async () => {
      const { askForForecast, pickDate, submit, send, errors } = render();

      await askForForecast();
      await submit();
      expect(errors()).toEqual(['تاریخ پیش‌بینی را انتخاب کنید.']);
      await pickDate('1405/10/19');
      await submit();

      expect(errors()).toEqual(['تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.']);
      expect(send).not.toHaveBeenCalled();
    });

    it('sends none of it once unticked again', async () => {
      const { askForForecast, submit, send } = render();

      await askForForecast();
      await askForForecast();
      await submit();

      expect(send).toHaveBeenCalledWith(
        expect.not.objectContaining({ forecast: expect.anything() }),
      );
    });
  });

  it('keeps a refusal in the dialog, and can be sent again', async () => {
    const send = vi.fn((): Observable<void> => refusal('sales-data-unavailable', 503));
    const { submit, alert, changed, close, submitButton } = render({}, send);

    await submit();
    expect(alert()).toBe('اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.');
    expect(changed).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);

    send.mockReturnValue(of(undefined));
    await submit();
    expect(close).toHaveBeenCalledWith(true);
  });

  it.each([
    ['customer-account-changed', 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.'],
    ['obligation-not-found', 'این تعهد یافت نشد.'],
    ['return-cheque-undecided', 'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.'],
  ])(
    'says why, has the page read again and sends nothing more once overtaken (%s)',
    async (type, message) => {
      const { submit, alert, changed, submitButton, close } = render(
        {},
        vi.fn(() => refusal(type, 409)),
      );

      await submit();

      expect(alert()).toBe(message);
      expect(changed).toHaveBeenCalledOnce();
      expect(submitButton().disabled).toBe(true);
      expect(close).not.toHaveBeenCalled();
    },
  );
});
