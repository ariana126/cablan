import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProformaDetail, AppSettlementTerm } from '../../core/finance/proformas-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { ProformaDeliveriesDialog } from './proforma-deliveries-dialog';
import { ProformaTermsDialog } from './proforma-terms-dialog';
import { AWAITING_PROFORMA, PREPAYMENT_TERM, REMAINDER_TERM } from './testing/proforma-detail';

const TERMS_URL = '/api/finance/proformas/r1/settlement-terms';
const DELIVERIES_URL = '/api/finance/proformas/r1/deliveries';

const APPROVED: AppProformaDetail = {
  ...AWAITING_PROFORMA,
  status: 'approved',
  approvalDate: '2026-12-03',
  version: 5,
  deliveries: [
    { number: 1, date: '2026-12-26', note: 'مرحله اول' },
    { number: 3, date: null, note: null },
  ],
  settlementTerms: {
    terms: [PREPAYMENT_TERM, REMAINDER_TERM],
    total: 165920000,
    finalAmount: 165920000,
    complete: false,
  },
};

const problem = (type: string, status: number, extra: object = {}) => ({
  type: `https://my-api-doc.dev/problems/${type}`,
  title: type,
  status,
  ...extra,
});

/** A flushed answer resolves the submission a macrotask later; then the view settles. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function render<T>(component: Type<T>, proforma: AppProformaDetail) {
  const close = vi.fn();
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideJalaliDateAdapter(),
      { provide: MAT_DIALOG_DATA, useValue: { proforma, changed } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  const root = fixture.nativeElement as HTMLElement;
  const loader = TestbedHarnessEnvironment.loader(fixture);
  await fixture.whenStable();

  const button = (name: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const group = (name: string) =>
    [...root.querySelectorAll<HTMLElement>('[role="group"], fieldset')].find(
      (candidate) => groupName(candidate) === name,
    );
  const groupName = (element: HTMLElement) =>
    element.getAttribute('aria-label') ?? text(element.querySelector(':scope > legend'));
  /** The `input`/`textarea` of the form field labelled exactly `label` inside `scope`. */
  const field = (label: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll<HTMLElement>('mat-form-field')]
      .find(
        (formField) => text(formField.querySelector('mat-label')).replace(/\s*\*$/, '') === label,
      )
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? null;
  const labels = (scope: ParentNode) =>
    [...scope.querySelectorAll('mat-form-field mat-label')].map((label) =>
      text(label).replace(/\s*\*$/, ''),
    );
  /** The `mat-select` of the form field labelled exactly `label` (its asterisk aside). */
  const select = async (groupSelector: string, label: string) => {
    const child = await loader.getChildLoader(groupSelector);
    const formField = await child.getHarness(
      MatFormFieldHarness.with({ floatingLabelText: new RegExp(`^${label}\\s*\\*?$`) }),
    );
    return (await formField.getControl(MatSelectHarness))!;
  };

  return {
    fixture,
    root,
    loader,
    close,
    changed,
    httpMock: TestBed.inject(HttpTestingController),
    button,
    group,
    groupNames: () =>
      [...root.querySelectorAll<HTMLElement>('fieldset')].map((element) => groupName(element)),
    field,
    labels,
    select,
    async type(input: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
    async click(name: string) {
      button(name)!.click();
      await fixture.whenStable();
    },
    async submit() {
      button('ثبت')!.click();
      await fixture.whenStable();
    },
  };
}

describe('ProformaTermsDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  describe('an add-on’s proposed terms (finance area 7b)', () => {
    const NOTE = 'پیشنهاد بر اساس شرایط پیش‌فاکتور 1405090801';
    const PROPOSED: AppProformaDetail = {
      ...AWAITING_PROFORMA,
      version: 1,
      termsProposal: {
        fromNumber: '1405090801',
        terms: [
          {
            prepayment: true,
            amountKind: 'fixed',
            amount: 24000000,
            methods: ['cash'],
            dueBasis: 'after-approval',
            dueDate: null,
            dueDays: 3,
            deliveryNumber: null,
          },
          {
            prepayment: false,
            amountKind: 'fixed',
            amount: 28000000,
            methods: ['cheque'],
            dueBasis: 'date',
            dueDate: null,
            dueDays: null,
            deliveryNumber: null,
          },
          {
            prepayment: false,
            amountKind: 'remainder',
            amount: null,
            methods: ['cheque'],
            dueBasis: 'after-invoice',
            dueDate: null,
            dueDays: 60,
            deliveryNumber: null,
          },
        ],
      },
    };

    it('opens on them with the note saying whose they are, and saves nothing by itself', async () => {
      const dialog = await render(ProformaTermsDialog, PROPOSED);

      expect(dialog.groupNames()).toEqual(['ردیف 1', 'ردیف 2', 'ردیف 3']);
      expect(text(dialog.root)).toContain(NOTE);
      expect(dialog.field('مبلغ (ریال)', dialog.group('ردیف 1'))?.value).toBe('۲۴٬۰۰۰٬۰۰۰');
      expect(dialog.field('تعداد روز', dialog.group('ردیف 3'))?.value).toBe('۶۰');
    });

    it('asks for the date and the delivery it leaves empty before sending', async () => {
      const dialog = await render(ProformaTermsDialog, PROPOSED);

      await dialog.submit();

      const errors = (row: string) =>
        [...(dialog.group(row)?.querySelectorAll('mat-error') ?? [])].map(text);
      expect(errors('ردیف 1')).toEqual([]);
      expect(errors('ردیف 2')).toEqual(['تاریخ سررسید را انتخاب کنید.']);
      expect(errors('ردیف 3')).toEqual(['تحویل را انتخاب کنید.']);
    });

    it('gives way to terms once saved', async () => {
      const dialog = await render(ProformaTermsDialog, {
        ...APPROVED,
        termsProposal: PROPOSED.termsProposal,
      });

      expect(text(dialog.root)).not.toContain('پیشنهاد بر اساس');
      expect(dialog.groupNames()).toEqual(['ردیف 1', 'ردیف 2']);
    });
  });

  it('is titled «ویرایش شرایط تسویه» and opens with one empty row while there are no terms', async () => {
    const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);

    expect(text(dialog.root.querySelector('h2'))).toBe('ویرایش شرایط تسویه');
    expect(dialog.groupNames()).toEqual(['ردیف 1']);
    expect(dialog.button('حذف ردیف 1', dialog.group('ردیف 1'))).toBeDefined();
    expect(dialog.button('افزودن ردیف')).toBeDefined();
    expect([...dialog.root.querySelectorAll('mat-dialog-actions button')].map(text)).toEqual([
      'انصراف',
      'ثبت',
    ]);
  });

  it('asks no reason while awaiting', async () => {
    const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);

    expect(dialog.field('دلیل')).toBeNull();
  });

  it('opens with the saved terms, one row each, every field as saved', async () => {
    const dialog = await render(ProformaTermsDialog, APPROVED);

    expect(dialog.groupNames()).toEqual(['ردیف 1', 'ردیف 2']);
    const first = await dialog.select('fieldset:nth-of-type(1)', 'نوع');
    expect(await first.getValueText()).toBe('پیش‌پرداخت');
    expect(dialog.field('درصد', dialog.group('ردیف 1'))?.value).toBe('۳۰');
    const methods = await dialog.select('fieldset:nth-of-type(2)', 'روش پرداخت');
    expect(await methods.getValueText()).toBe('نقد/واریز، چک');
    const delivery = await dialog.select('fieldset:nth-of-type(2)', 'تحویل');
    expect(await delivery.getValueText()).toBe('تحویل 1');
  });

  it('shows the fields each amount kind and due basis needs, and no others', async () => {
    const dialog = await render(ProformaTermsDialog, APPROVED);

    // Row 1: a percentage after approval.
    expect(dialog.labels(dialog.group('ردیف 1')!)).toEqual([
      'نوع',
      'نوع مبلغ',
      'درصد',
      'روش پرداخت',
      'مبنای سررسید',
      'تعداد روز',
    ]);
    // Row 2: the remainder after an invoice — no amount, a delivery to choose.
    expect(dialog.labels(dialog.group('ردیف 2')!)).toEqual([
      'نوع',
      'نوع مبلغ',
      'روش پرداخت',
      'مبنای سررسید',
      'تعداد روز',
      'تحویل',
    ]);

    const kind = await dialog.select('fieldset:nth-of-type(1)', 'نوع مبلغ');
    await kind.clickOptions({ text: 'مبلغ ثابت' });
    const basis = await dialog.select('fieldset:nth-of-type(1)', 'مبنای سررسید');
    await basis.clickOptions({ text: 'تاریخ ثابت' });
    await dialog.fixture.whenStable();

    expect(dialog.labels(dialog.group('ردیف 1')!)).toEqual([
      'نوع',
      'نوع مبلغ',
      'مبلغ (ریال)',
      'روش پرداخت',
      'مبنای سررسید',
      'تاریخ سررسید',
    ]);
    expect(dialog.button('باز کردن تقویم تاریخ سررسید', dialog.group('ردیف 1'))).toBeDefined();
  });

  it('offers the schedule’s deliveries as «تحویل K»', async () => {
    const dialog = await render(ProformaTermsDialog, APPROVED);

    const delivery = await dialog.select('fieldset:nth-of-type(2)', 'تحویل');
    await delivery.open();
    const options = await delivery.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
      'تحویل 1',
      'تحویل 3',
    ]);
  });

  it('adds a row with «افزودن ردیف» and removes one with «حذف ردیف N»', async () => {
    const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);

    await dialog.click('افزودن ردیف');
    expect(dialog.groupNames()).toEqual(['ردیف 1', 'ردیف 2']);

    dialog.button('حذف ردیف 1', dialog.group('ردیف 1'))!.click();
    await dialog.fixture.whenStable();
    expect(dialog.groupNames()).toEqual(['ردیف 1']);
  });

  it('saves the rows as terms, with the version the page read, then closes', async () => {
    const dialog = await render(ProformaTermsDialog, { ...AWAITING_PROFORMA, version: 2 });

    await (
      await dialog.select('fieldset:nth-of-type(1)', 'نوع')
    ).clickOptions({ text: 'پیش‌پرداخت' });
    await (
      await dialog.select('fieldset:nth-of-type(1)', 'نوع مبلغ')
    ).clickOptions({
      text: 'مبلغ ثابت',
    });
    await dialog.fixture.whenStable();
    await dialog.type(dialog.field('مبلغ (ریال)'), '۵۰,۰۰۰,۰۰۰');
    await (
      await dialog.select('fieldset:nth-of-type(1)', 'روش پرداخت')
    ).clickOptions({
      text: 'نقد/واریز',
    });
    await (
      await dialog.select('fieldset:nth-of-type(1)', 'مبنای سررسید')
    ).clickOptions({
      text: 'پس از تأیید',
    });
    await dialog.fixture.whenStable();
    await dialog.type(dialog.field('تعداد روز'), '3');
    await dialog.submit();

    const request = dialog.httpMock.expectOne({ method: 'PUT', url: TERMS_URL });
    expect(request.request.body).toEqual({
      expectedVersion: 2,
      reason: null,
      terms: [
        {
          prepayment: true,
          amountKind: 'fixed',
          amount: 50000000,
          methods: ['cash'],
          dueBasis: 'after-approval',
          dueDate: null,
          dueDays: 3,
          deliveryNumber: null,
        },
      ],
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);

    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  describe('grouping amounts', () => {
    const FIXED_TERM = { ...PREPAYMENT_TERM, amountKind: 'fixed' as const, amount: 50000000 };
    const withTerms = (terms: AppSettlementTerm[]): AppProformaDetail => ({
      ...AWAITING_PROFORMA,
      settlementTerms: { ...APPROVED.settlementTerms!, terms },
    });
    const chooseAmountKind = async (
      dialog: Awaited<ReturnType<typeof render>>,
      kind: 'مبلغ ثابت' | 'درصد',
    ) => {
      const select = await dialog.select('fieldset:nth-of-type(1)', 'نوع مبلغ');
      await select.clickOptions({ text: kind });
      await dialog.fixture.whenStable();
    };

    it('opens a fixed amount grouped', async () => {
      const dialog = await render(ProformaTermsDialog, withTerms([FIXED_TERM]));

      expect(dialog.field('مبلغ (ریال)')?.value).toBe('۵۰٬۰۰۰٬۰۰۰');
    });

    it('groups a fixed amount as it is typed, but not a percentage or a number of days', async () => {
      const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);

      await dialog.type(dialog.field('مبلغ (ریال)'), '1000');
      expect(dialog.field('مبلغ (ریال)')?.value).toBe('۱٬۰۰۰');
      await dialog.type(dialog.field('تعداد روز'), '1000');
      expect(dialog.field('تعداد روز')?.value).toBe('1000');

      await chooseAmountKind(dialog, 'درصد');
      await dialog.type(dialog.field('درصد'), '1000');
      expect(dialog.field('درصد')?.value).toBe('1000');
    });

    it('groups a value carried over from a percentage once the amount is fixed', async () => {
      const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);
      await chooseAmountKind(dialog, 'درصد');
      await dialog.type(dialog.field('درصد'), '50');
      expect(dialog.field('درصد')?.value).toBe('50');

      await chooseAmountKind(dialog, 'مبلغ ثابت');
      expect(dialog.field('مبلغ (ریال)')?.value).toBe('۵۰');

      await dialog.type(dialog.field('مبلغ (ریال)'), '۵۰00');
      expect(dialog.field('مبلغ (ریال)')?.value).toBe('۵٬۰۰۰');
    });

    it('keeps a fixed amount when the percentage row above it is removed', async () => {
      const dialog = await render(ProformaTermsDialog, withTerms([PREPAYMENT_TERM, FIXED_TERM]));
      await dialog.type(dialog.field('درصد', dialog.group('ردیف 1')), '40');

      await dialog.click('حذف ردیف 1');
      expect(dialog.field('مبلغ (ریال)', dialog.group('ردیف 1'))?.value).toBe('۵۰٬۰۰۰٬۰۰۰');
      await dialog.submit();

      const request = dialog.httpMock.expectOne({ method: 'PUT', url: TERMS_URL });
      expect(request.request.body.terms).toMatchObject([{ amountKind: 'fixed', amount: 50000000 }]);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await settle(dialog.fixture);
    });
  });

  it('sends nothing while a row lacks what its kind and basis need, saying so under each field', async () => {
    const dialog = await render(ProformaTermsDialog, AWAITING_PROFORMA);

    await dialog.submit();

    dialog.httpMock.expectNone(TERMS_URL);
    const errors = [...dialog.root.querySelectorAll('mat-error')].map(text);
    expect(errors).toContain('مبلغ (ریال) را وارد کنید.');
    expect(errors).toContain('روش پرداخت را انتخاب کنید.');
  });

  it('refuses a percentage outside 1–100 on its field', async () => {
    const dialog = await render(ProformaTermsDialog, APPROVED);

    await dialog.type(dialog.field('درصد', dialog.group('ردیف 1')), '120');
    await dialog.type(dialog.field('دلیل'), 'به درخواست مشتری');
    await dialog.submit();

    dialog.httpMock.expectNone(TERMS_URL);
    expect([...dialog.root.querySelectorAll('mat-error')].map(text)).toContain(
      'درصد باید عددی صحیح از ۱ تا ۱۰۰ باشد.',
    );
  });

  describe('once approved', () => {
    it('asks a reason, and sends nothing without one', async () => {
      const dialog = await render(ProformaTermsDialog, APPROVED);

      await dialog.submit();

      dialog.httpMock.expectNone(TERMS_URL);
      expect([...dialog.root.querySelectorAll('mat-error')].map(text)).toContain(
        'دلیل را بنویسید.',
      );
    });

    it('sends the saved terms back unchanged with the reason, trimmed', async () => {
      const dialog = await render(ProformaTermsDialog, APPROVED);

      await dialog.type(dialog.field('دلیل'), '  به درخواست مشتری ');
      await dialog.submit();

      const request = dialog.httpMock.expectOne({ method: 'PUT', url: TERMS_URL });
      expect(request.request.body).toEqual({
        expectedVersion: 5,
        reason: 'به درخواست مشتری',
        terms: [
          {
            prepayment: true,
            amountKind: 'percentage',
            amount: 30,
            methods: ['cash'],
            dueBasis: 'after-approval',
            dueDate: null,
            dueDays: 3,
            deliveryNumber: null,
          },
          {
            prepayment: false,
            amountKind: 'remainder',
            amount: null,
            methods: ['cash', 'cheque'],
            dueBasis: 'after-invoice',
            dueDate: null,
            dueDays: 30,
            deliveryNumber: 1,
          },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await settle(dialog.fixture);
    });

    it('shows a refusal in the dialog’s alert and stays open', async () => {
      const dialog = await render(ProformaTermsDialog, APPROVED);

      await dialog.type(dialog.field('دلیل'), 'به درخواست مشتری');
      await dialog.submit();
      dialog.httpMock
        .expectOne(TERMS_URL)
        .flush(problem('settlement-terms-exceed-final-amount', 400), {
          status: 400,
          statusText: 'Bad Request',
        });
      await settle(dialog.fixture);

      expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
        'مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.',
      );
      expect(dialog.close).not.toHaveBeenCalled();
    });

    it('says someone else changed it, tells the page to read it again and saves no more', async () => {
      const dialog = await render(ProformaTermsDialog, APPROVED);

      await dialog.type(dialog.field('دلیل'), 'به درخواست مشتری');
      await dialog.submit();
      dialog.httpMock
        .expectOne(TERMS_URL)
        .flush(problem('proforma-changed', 409), { status: 409, statusText: 'Conflict' });
      await settle(dialog.fixture);

      expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
        'توسط کاربر دیگری تغییر کرده است',
      );
      expect(dialog.changed).toHaveBeenCalled();
      expect(dialog.button('ثبت')?.disabled).toBe(true);
    });
  });
});

describe('ProformaDeliveriesDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled «ویرایش برنامه تحویل» and opens with the saved deliveries, an undated one ticked «تاریخ نامشخص»', async () => {
    const dialog = await render(ProformaDeliveriesDialog, APPROVED);

    expect(text(dialog.root.querySelector('h2'))).toBe('ویرایش برنامه تحویل');
    expect(dialog.groupNames()).toEqual(['تحویل 1', 'تحویل 3']);
    expect(dialog.field('توضیح', dialog.group('تحویل 1'))?.value).toBe('مرحله اول');
    expect(dialog.field('تاریخ تحویل', dialog.group('تحویل 1'))?.value).toBe('1405/10/05');
    const unknown = await (
      await dialog.loader.getChildLoader('fieldset:nth-of-type(2)')
    ).getHarness(MatCheckboxHarness.with({ label: 'تاریخ نامشخص' }));
    expect(await unknown.isChecked()).toBe(true);
    expect(dialog.field('تاریخ تحویل', dialog.group('تحویل 3'))?.disabled).toBe(true);
    expect(dialog.button('حذف تحویل 3', dialog.group('تحویل 3'))).toBeDefined();
  });

  it('gives a new delivery the largest number + 1', async () => {
    const dialog = await render(ProformaDeliveriesDialog, APPROVED);

    await dialog.click('افزودن تحویل');

    expect(dialog.groupNames()).toEqual(['تحویل 1', 'تحویل 3', 'تحویل 4']);
  });

  it('numbers the first delivery 1, and asks no reason while awaiting', async () => {
    const dialog = await render(ProformaDeliveriesDialog, AWAITING_PROFORMA);

    expect(dialog.groupNames()).toEqual([]);
    expect(dialog.field('دلیل')).toBeNull();
    await dialog.click('افزودن تحویل');
    expect(dialog.groupNames()).toEqual(['تحویل 1']);
  });

  it('says a new delivery needs a date or «تاریخ نامشخص»', async () => {
    const dialog = await render(ProformaDeliveriesDialog, AWAITING_PROFORMA);

    await dialog.click('افزودن تحویل');
    await dialog.submit();

    dialog.httpMock.expectNone(DELIVERIES_URL);
    expect([...dialog.root.querySelectorAll('mat-error')].map(text)).toContain(
      'تاریخ تحویل را انتخاب کنید.',
    );
  });

  it('saves the schedule — an undated delivery as null, a blank note as null — with the reason', async () => {
    const dialog = await render(ProformaDeliveriesDialog, APPROVED);

    await dialog.click('افزودن تحویل');
    const unknown = await (
      await dialog.loader.getChildLoader('fieldset:nth-of-type(3)')
    ).getHarness(MatCheckboxHarness.with({ label: 'تاریخ نامشخص' }));
    await unknown.check();
    await dialog.type(dialog.field('توضیح', dialog.group('تحویل 4')), ' مرحله سوم ');
    await dialog.type(dialog.field('توضیح', dialog.group('تحویل 1')), '   ');
    await dialog.type(dialog.field('دلیل'), 'تاریخ دوم معلوم شد');
    await dialog.submit();

    const request = dialog.httpMock.expectOne({ method: 'PUT', url: DELIVERIES_URL });
    expect(request.request.body).toEqual({
      expectedVersion: 5,
      reason: 'تاریخ دوم معلوم شد',
      deliveries: [
        { number: 1, date: '2026-12-26', note: null },
        { number: 3, date: null, note: null },
        { number: 4, date: null, note: 'مرحله سوم' },
      ],
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);

    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('can be sent again after a refusal while a delivery ticked «تاریخ نامشخص» keeps a day before the pro-forma’s', async () => {
    const dialog = await render(ProformaDeliveriesDialog, {
      ...APPROVED,
      deliveries: [{ number: 1, date: '2026-01-01', note: null }],
    });
    const unknown = await dialog.loader.getHarness(
      MatCheckboxHarness.with({ label: 'تاریخ نامشخص' }),
    );
    await unknown.check();
    await dialog.type(dialog.field('دلیل'), 'تاریخ هنوز معلوم نیست');
    await dialog.submit();
    dialog.httpMock
      .expectOne(DELIVERIES_URL)
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await settle(dialog.fixture);

    await dialog.submit();

    dialog.httpMock
      .expectOne(DELIVERIES_URL)
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);
    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('names the terms using a removed delivery when the API refuses its removal', async () => {
    const dialog = await render(ProformaDeliveriesDialog, APPROVED);

    dialog.button('حذف تحویل 1', dialog.group('تحویل 1'))!.click();
    await dialog.fixture.whenStable();
    expect(dialog.groupNames()).toEqual(['تحویل 3']);
    await dialog.type(dialog.field('دلیل'), 'لغو مرحله اول');
    await dialog.submit();
    dialog.httpMock
      .expectOne(DELIVERIES_URL)
      .flush(problem('delivery-in-use', 409, { terms: ['قسط 1'] }), {
        status: 409,
        statusText: 'Conflict',
      });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe(
      'تحویل 1 در «قسط 1» استفاده شده است و حذف نمی شود.',
    );
  });
});
