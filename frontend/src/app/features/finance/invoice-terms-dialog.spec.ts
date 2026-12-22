import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppInvoiceDetail } from '../../core/finance/invoices-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { InvoiceTermsDialog } from './invoice-terms-dialog';
import { INVOICE_WITH_TERMS, INVOICE_WITHOUT_TERMS } from './testing/invoice-detail';

const URL = '/api/finance/invoices/inv-10800/settlement-terms';
const WHOLE_AMOUNT = 'کل مبلغ در تاریخ فاکتور';
const REMAINDER_IN_CASH = {
  amountKind: 'remainder',
  amount: null,
  methods: ['cash'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 0,
};

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function render(invoice: AppInvoiceDetail = INVOICE_WITHOUT_TERMS) {
  const close = vi.fn();
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideJalaliDateAdapter(),
      { provide: MAT_DIALOG_DATA, useValue: { invoice, changed } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceTermsDialog);
  const root = fixture.nativeElement as HTMLElement;
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const httpMock = TestBed.inject(HttpTestingController);
  await fixture.whenStable();

  const button = (name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const row = (position: number) => root.querySelectorAll<HTMLElement>('fieldset')[position - 1];
  const field = (label: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll('mat-form-field')]
      .find((candidate) => text(candidate.querySelector('mat-label')) === label)
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? null;
  const select = async (position: number, label: string) => {
    const child = await loader.getChildLoader(`fieldset:nth-of-type(${position})`);
    const formField = await child.getHarness(
      MatFormFieldHarness.with({ floatingLabelText: label }),
    );
    return (await formField.getControl(MatSelectHarness))!;
  };

  return {
    fixture,
    root,
    httpMock,
    close,
    changed,
    button,
    row,
    field,
    select,
    rowNames: () => [...root.querySelectorAll('fieldset > legend')].map(text),
    labels: (position: number) => [...row(position).querySelectorAll('mat-label')].map(text),
    errors: () => [...root.querySelectorAll('mat-error')].map(text),
    alert: () => text(root.querySelector('[role="alert"]')),
    total: () =>
      text(
        [...root.querySelectorAll('dt')].find((term) => text(term) === 'جمع (ریال)')
          ?.nextElementSibling,
      ),
    async choose(position: number, label: string, option: string) {
      await (await select(position, label)).clickOptions({ text: option });
      await fixture.whenStable();
    },
    async type(input: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
    async click(name: string) {
      button(name)!.click();
      await fixture.whenStable();
    },
    /** The one save on its way, answered; its answer comes round a macrotask later. */
    async answer(type?: string, status = 204, extra: object = {}) {
      const request = httpMock.expectOne({ method: 'PUT', url: URL });
      request.flush(
        type ? { type: `https://my-api-doc.dev/problems/${type}`, status, ...extra } : null,
        { status, statusText: 'x' },
      );
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      return request.request.body;
    },
  };
}

describe('InvoiceTermsDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('opens «ثبت شرایط تسویه» with one empty row, no method chosen and no reason asked', async () => {
    const dialog = await render();

    expect(text(dialog.root.querySelector('h2'))).toBe('ثبت شرایط تسویه');
    expect(dialog.rowNames()).toEqual(['ردیف 1']);
    expect(dialog.labels(1)).toEqual([
      'نوع مبلغ',
      'مبلغ (ریال)',
      'روش پرداخت',
      'مبنای سررسید',
      'تعداد روز',
    ]);
    expect(await (await dialog.select(1, 'روش پرداخت')).getValueText()).toBe('');
    expect(dialog.field('دلیل')).toBeNull();
  });

  it('offers «تاریخ مشخص» and «پس از فاکتور», each with its own field', async () => {
    const dialog = await render();

    const basis = await dialog.select(1, 'مبنای سررسید');
    await basis.open();
    expect(await Promise.all((await basis.getOptions()).map((o) => o.getText()))).toEqual([
      'تاریخ مشخص',
      'پس از فاکتور',
    ]);
    await dialog.choose(1, 'مبنای سررسید', 'تاریخ مشخص');

    expect(dialog.labels(1).at(-1)).toBe('تاریخ سررسید');
  });

  it('opens «ویرایش شرایط تسویه» with the saved terms and a reason to write', async () => {
    const dialog = await render(INVOICE_WITH_TERMS);

    expect(text(dialog.root.querySelector('h2'))).toBe('ویرایش شرایط تسویه');
    expect(dialog.rowNames()).toEqual(['ردیف 1', 'ردیف 2']);
    expect(dialog.field('درصد', dialog.row(1))?.value).toBe('۴۰');
    expect(dialog.field('تعداد روز', dialog.row(1))?.value).toBe('۰');
    expect(await (await dialog.select(2, 'روش پرداخت')).getValueText()).toBe('نقد/واریز، چک');
    expect(dialog.field('تاریخ سررسید', dialog.row(2))?.value).toBe('1405/12/03');
    expect(dialog.field('دلیل')).not.toBeNull();
  });

  it('fills one remainder row for «کل مبلغ در تاریخ فاکتور» and sends nothing', async () => {
    const dialog = await render();
    await dialog.click('افزودن ردیف');

    await dialog.click(WHOLE_AMOUNT);

    dialog.httpMock.expectNone(URL);
    expect(dialog.rowNames()).toEqual(['ردیف 1']);
    expect(await (await dialog.select(1, 'نوع مبلغ')).getValueText()).toBe('الباقی');
    expect(await (await dialog.select(1, 'روش پرداخت')).getValueText()).toBe('نقد/واریز');
    expect(await (await dialog.select(1, 'مبنای سررسید')).getValueText()).toBe('پس از فاکتور');
    expect(dialog.field('تعداد روز')?.value).toBe('۰');
  });

  it('sends what the shortcut filled with the version and amount seen, then closes', async () => {
    const dialog = await render();
    await dialog.click(WHOLE_AMOUNT);
    await dialog.click('ثبت');

    expect(await dialog.answer()).toEqual({
      expectedVersion: 0,
      expectedAmount: 50000000,
      reason: null,
      terms: [REMAINDER_IN_CASH],
    });
    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('sums the rows as they are typed, beside the amount to reach', async () => {
    const dialog = await render();
    const facts = [...dialog.root.querySelectorAll('dl dt')].map(text);
    expect(facts).toEqual(['مبلغ بدون پیش‌فاکتور (ریال)', 'جمع (ریال)']);
    expect(dialog.total()).toBe('۰');

    await dialog.type(dialog.field('مبلغ (ریال)', dialog.row(1)), '۲۰۰۰۰۰۰۰');
    expect(dialog.total()).toBe('۲۰٬۰۰۰٬۰۰۰');

    await dialog.click('افزودن ردیف');
    await dialog.choose(2, 'نوع مبلغ', 'درصد');
    await dialog.type(dialog.field('درصد', dialog.row(2)), '10');
    expect(dialog.total()).toBe('۲۵٬۰۰۰٬۰۰۰');

    await dialog.choose(2, 'نوع مبلغ', 'الباقی');
    expect(dialog.total()).toBe('۵۰٬۰۰۰٬۰۰۰');

    // More than the invoice: the remainder can take nothing back.
    await dialog.type(dialog.field('مبلغ (ریال)', dialog.row(1)), '70000000');
    expect(dialog.total()).toBe('۷۰٬۰۰۰٬۰۰۰');
  });

  it('sums percentages reaching 100 to the whole amount, as they are rounded', async () => {
    const percentage = INVOICE_WITH_TERMS.terms![0];
    const dialog = await render({
      ...INVOICE_WITH_TERMS,
      amount: 7,
      terms: [
        { ...percentage, amount: 10 },
        { ...percentage, amount: 90 },
      ],
    });
    expect(dialog.total()).toBe('۷');

    await dialog.type(dialog.field('درصد', dialog.row(2)), '80');
    // ⌊0.7⌋ + ⌊5.6⌋
    expect(dialog.total()).toBe('۵');
  });

  it('says what a row lacks under each field, and sends nothing', async () => {
    const dialog = await render();
    await dialog.click('ثبت');

    expect(dialog.errors()).toEqual([
      'مبلغ (ریال) را وارد کنید.',
      'روش پرداخت را انتخاب کنید.',
      'تعداد روز را وارد کنید.',
    ]);

    await dialog.choose(1, 'مبنای سررسید', 'تاریخ مشخص');
    await dialog.click('ثبت');
    expect(dialog.errors()).toContain('تاریخ سررسید را انتخاب کنید.');
    dialog.httpMock.expectNone(URL);
  });

  it('refuses a due date before the invoice’s own', async () => {
    const [, remainder] = INVOICE_WITH_TERMS.terms!;
    const dialog = await render({
      ...INVOICE_WITH_TERMS,
      terms: [{ ...remainder, dueDate: '2026-12-22' }],
    });
    await dialog.type(dialog.field('دلیل'), 'توافق تازه');
    await dialog.click('ثبت');

    dialog.httpMock.expectNone(URL);
    expect(dialog.errors()).toEqual(['تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.']);
  });

  it('asks a reason while terms are in force, and sends it trimmed with every row', async () => {
    const dialog = await render(INVOICE_WITH_TERMS);
    await dialog.click('ثبت');
    dialog.httpMock.expectNone(URL);
    expect(dialog.errors()).toEqual(['دلیل را بنویسید.']);

    await dialog.type(dialog.field('دلیل'), '  مشتری چک داد ');
    await dialog.click('ثبت');

    expect(await dialog.answer()).toEqual({
      expectedVersion: 3,
      expectedAmount: 50000000,
      reason: 'مشتری چک داد',
      terms: [
        {
          amountKind: 'percentage',
          amount: 40,
          methods: ['cash'],
          dueBasis: 'after-invoice',
          dueDate: null,
          dueDays: 0,
        },
        {
          amountKind: 'remainder',
          amount: null,
          methods: ['cash', 'cheque'],
          dueBasis: 'date',
          dueDate: '2027-02-22',
          dueDays: null,
        },
      ],
    });
  });

  it('warns of each pro-forma not fully invoiced yet, without holding the save back', async () => {
    const dialog = await render({
      ...INVOICE_WITHOUT_TERMS,
      openProformas: [
        { proformaReference: 'k-1', proformaNumber: '1405090201', amount: 12117600000 },
        { proformaReference: 'k-2', proformaNumber: '1405090801', amount: 80000000 },
      ],
    });

    const warning = text(dialog.root.querySelector('.dialog-notice'));
    expect(warning).toContain('1405090201 (۱۲٬۱۱۷٬۶۰۰٬۰۰۰ ریال)، 1405090801 (۸۰٬۰۰۰٬۰۰۰ ریال)');
    expect(dialog.button('ثبت')!.disabled).toBe(false);
  });

  it('warns of nothing when the customer has none', async () => {
    const dialog = await render();

    expect(dialog.root.querySelector('.dialog-notice')).toBeNull();
  });

  it.each([
    [
      'invoice-terms-total-mismatch',
      400,
      'مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.',
    ],
    ['settlement-terms-multiple-remainders', 400, 'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.'],
    [
      'invoice-still-converted',
      409,
      'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.',
    ],
  ])('says %s in its alert and stays open, to be sent again', async (type, status, message) => {
    const dialog = await render();
    await dialog.click(WHOLE_AMOUNT);
    await dialog.click('ثبت');
    await dialog.answer(type, status);

    expect(dialog.alert()).toBe(message);
    expect(dialog.close).not.toHaveBeenCalled();
    expect(dialog.changed).not.toHaveBeenCalled();
    expect(dialog.button('ثبت')!.disabled).toBe(false);
  });

  it('has the page read again when something was paid, and can still be sent', async () => {
    const dialog = await render();
    await dialog.click(WHOLE_AMOUNT);
    await dialog.click('ثبت');
    await dialog.answer('obligation-settled', 409);

    expect(dialog.alert()).toContain('تسویه شده است');
    expect(dialog.close).not.toHaveBeenCalled();
    expect(dialog.changed).toHaveBeenCalledTimes(1);
    expect(dialog.button('ثبت')!.disabled).toBe(false);
  });

  it.each([
    ['invoice-agreement-changed', 'شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.'],
    ['sales-invoice-amount-changed', 'مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.'],
  ])('has the page read again on %s, and sends no more', async (type, message) => {
    const dialog = await render();
    await dialog.click(WHOLE_AMOUNT);
    await dialog.click('ثبت');
    await dialog.answer(type, 409);

    expect(dialog.alert()).toBe(message);
    expect(dialog.changed).toHaveBeenCalledTimes(1);
    expect(dialog.button('ثبت')!.disabled).toBe(true);
  });
});
