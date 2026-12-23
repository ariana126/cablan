import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppInvoiceDetail } from '../../core/finance/invoices-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { InvoicePage } from './invoice-page';
import { INVOICE_WITH_TERMS, INVOICE_WITHOUT_TERMS } from './testing/invoice-detail';
import { DECIDED_RETURN, LOST_RETURN, UNDECIDED_RETURN } from './testing/return-part';

const URL = '/api/finance/invoices/inv-10800';

const PAID: AppInvoiceDetail = {
  ...INVOICE_WITH_TERMS,
  canSaveTerms: false,
  canRemoveTerms: false,
  obligations: [
    { ...INVOICE_WITH_TERMS.obligations[0], settled: 5000000, stillOwed: 15000000 },
    ...INVOICE_WITH_TERMS.obligations.slice(1),
  ],
};

/** `PAID` with its two active obligations settled from these accounts, one after the other. */
function paidFrom(...accounts: string[]): AppInvoiceDetail {
  return {
    ...PAID,
    obligations: PAID.obligations.map((obligation, index) => ({
      ...obligation,
      settlements: accounts
        .filter((_account, position) => obligation.state === 'active' && position % 2 === index)
        .map((accountDetailCode, position) => ({
          id: `s-${index}-${position}`,
          kind: 'credit-spend' as const,
          amount: 1000000,
          accountDetailCode,
          receipt: null,
          returnNumber: null,
        })),
    })),
  };
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function setUp() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });
  const fixture = TestBed.createComponent(InvoicePage);
  fixture.componentRef.setInput('reference', 'inv-10800');
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    root,
    httpMock: TestBed.inject(HttpTestingController),
    facts: () => {
      const values = [...root.querySelectorAll('dl dd')].map(text);
      return [...root.querySelectorAll('dl dt')].map((term, index) => [text(term), values[index]]);
    },
    table: (name: string) => {
      const table = root.querySelector(`table[aria-label="${name}"]`);
      return {
        headers: [...(table?.querySelectorAll('thead th') ?? [])].map(text),
        rows: [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
          [...row.querySelectorAll('td')].map(text),
        ),
      };
    },
    region: (name: string) =>
      [...root.querySelectorAll<HTMLElement>('section[aria-labelledby]')].find(
        (section) =>
          text(root.querySelector(`#${section.getAttribute('aria-labelledby')}`)) === name,
      ),
    accountLinks: (within: Element | null | undefined) =>
      [...(within?.querySelectorAll('a') ?? [])].map((link) => [
        text(link),
        link.getAttribute('href'),
      ]),
    button: (name: string) =>
      [...root.querySelectorAll('button')].find((button) => text(button) === name),
  };
}

async function loaded(body: AppInvoiceDetail) {
  const page = setUp();
  page.httpMock.expectOne({ method: 'GET', url: URL }).flush(body);
  await page.fixture.whenStable();
  return page;
}

function dialogButton(name: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')].find(
    (button) => text(button) === name,
  );
}

/** The page's next read, once a dialog's answer has gone round. */
async function reread(httpMock: HttpTestingController) {
  return vi.waitFor(() => {
    TestBed.inject(ApplicationRef).tick();
    return httpMock.expectOne({ method: 'GET', url: URL });
  });
}

describe('InvoicePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows a progress bar and no facts until the invoice is read', async () => {
    const { root, httpMock, fixture } = setUp();

    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(root.querySelector('dl')).toBeNull();

    httpMock.expectOne(URL).flush(INVOICE_WITHOUT_TERMS);
    await fixture.whenStable();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('states the invoice’s facts, the customer leading to their account', async () => {
    const { root, facts } = await loaded(INVOICE_WITHOUT_TERMS);

    expect(text(root.querySelector('h1'))).toBe('فاکتور 10800');
    expect(facts()).toEqual([
      ['مشتری', 'پناهنده (02/5/700)'],
      ['تاریخ', '۱۴۰۵/۱۰/۰۳'],
      ['مبلغ کل (ریال)', '۶۰٬۰۰۰٬۰۰۰'],
      ['مبلغ بدون پیش‌فاکتور (ریال)', '۵۰٬۰۰۰٬۰۰۰'],
    ]);
    expect(root.querySelector('dl a')?.getAttribute('href')).toBe(
      '/finance/customer-accounts/02%2F5%2F700',
    );
  });

  it('is headed by the reference once Nosa has dropped the invoice, «-» for its facts', async () => {
    const { root, facts } = await loaded({
      ...INVOICE_WITH_TERMS,
      inNosa: false,
      number: null,
      date: null,
      customer: null,
      amount: null,
      totalAmount: null,
      canSaveTerms: false,
      flags: ['invoice-mismatch'],
    });

    expect(text(root.querySelector('h1'))).toBe('فاکتور inv-10800');
    expect(facts().map(([, value]) => value)).toEqual(['-', '-', '-', '-']);
    expect(root.querySelector('dl a')).toBeNull();
  });

  it('offers to register terms while there are none, and nothing to remove', async () => {
    const { button, root } = await loaded(INVOICE_WITHOUT_TERMS);

    expect(button('ثبت شرایط تسویه')).toBeDefined();
    expect(button('ویرایش شرایط تسویه')).toBeUndefined();
    expect(button('حذف شرایط تسویه')).toBeUndefined();
    expect(text(root)).toContain('شرایط تسویه ثبت نشده است.');
    expect(text(root)).toContain('تعهدی ثبت نشده است.');
  });

  it('offers to edit and to remove the terms in force', async () => {
    const { button } = await loaded(INVOICE_WITH_TERMS);

    expect(button('ثبت شرایط تسویه')).toBeUndefined();
    expect(button('ویرایش شرایط تسویه')).toBeDefined();
    expect(button('حذف شرایط تسویه')).toBeDefined();
  });

  it('offers neither once something is paid, and says why', async () => {
    const { button, root } = await loaded(PAID);

    expect(button('ویرایش شرایط تسویه')).toBeUndefined();
    expect(button('حذف شرایط تسویه')).toBeUndefined();
    expect(text(root)).toContain(
      'بخشی از تعهدات این فاکتور تسویه شده است؛ برای تغییر یا حذف شرایط، ابتدا تخصیص‌های آن را در حساب مشتری برگردانید.',
    );
  });

  it('leads to every other account that paid it, once each, once its customer changed', async () => {
    const { root, facts, region, accountLinks } = await loaded({
      ...paidFrom('02/1/900', '02/5/700', '02/1/800', '02/1/900'),
      flags: ['customer-mismatch', 'bounced-cheque'],
    });
    const others = [
      ['حساب مشتری 02/1/900', '/finance/customer-accounts/02%2F1%2F900'],
      ['حساب مشتری 02/1/800', '/finance/customer-accounts/02%2F1%2F800'],
    ];

    expect(accountLinks(root.querySelector('.terms-locked'))).toEqual(others);
    const [mismatch, bounced] = region('هشدارها')!.querySelectorAll('li');
    expect(accountLinks(mismatch)).toEqual(others);
    expect(accountLinks(bounced)).toEqual([]);
    expect(facts()[0]).toEqual(['مشتری', 'پناهنده (02/5/700)']);
  });

  it('leads to every account that paid an invoice Nosa has dropped', async () => {
    const { root, accountLinks } = await loaded({
      ...paidFrom('02/5/700', '02/1/900'),
      inNosa: false,
      number: null,
      date: null,
      customer: null,
      amount: null,
      totalAmount: null,
      flags: ['invoice-mismatch'],
    });

    expect(accountLinks(root.querySelector('.terms-locked'))).toEqual([
      ['حساب مشتری 02/5/700', '/finance/customer-accounts/02%2F5%2F700'],
      ['حساب مشتری 02/1/900', '/finance/customer-accounts/02%2F1%2F900'],
    ]);
  });

  it('adds no account while only the customer’s own paid', async () => {
    const { root, accountLinks } = await loaded(paidFrom('02/5/700'));

    expect(root.querySelector('.terms-locked')).not.toBeNull();
    expect(accountLinks(root.querySelector('.terms-locked'))).toEqual([]);
  });

  it('lists the terms, and the obligations with those out marked', async () => {
    const { table } = await loaded(INVOICE_WITH_TERMS);

    expect(table('شرایط تسویه')).toEqual({
      headers: ['عنوان', 'مبلغ', 'روش پرداخت', 'سررسید'],
      rows: [
        ['قسط 1', '۴۰ درصد', 'نقد/واریز', '۰ روز پس از فاکتور'],
        ['قسط 2', 'الباقی', 'نقد/واریز، چک', '۱۴۰۵/۱۲/۰۳'],
      ],
    });
    expect(table('تعهدات')).toEqual({
      headers: ['تعهد', 'مبلغ', 'سررسید', 'روش پرداخت', 'تسویه‌شده', 'باقی‌مانده', 'وضعیت'],
      rows: [
        ['قسط 1', '۲۰٬۰۰۰٬۰۰۰', '۱۴۰۵/۱۰/۰۳', 'نقد/واریز', '۰', '۲۰٬۰۰۰٬۰۰۰', 'فعال'],
        ['قسط 2', '۳۰٬۰۰۰٬۰۰۰', '۱۴۰۵/۱۲/۰۳', 'نقد/واریز، چک', '۰', '۳۰٬۰۰۰٬۰۰۰', 'فعال'],
        ['قسط 1', '۵۰٬۰۰۰٬۰۰۰', '۱۴۰۵/۱۰/۰۳', 'نقد/واریز', '۰', '۵۰٬۰۰۰٬۰۰۰', 'خارج از محاسبه'],
      ],
    });
  });

  it('lists the history newest first, on Tehran’s clock, «-» for no reason', async () => {
    const { table } = await loaded(INVOICE_WITH_TERMS);

    expect(table('سابقه')).toEqual({
      headers: ['کاربر', 'تاریخ و زمان', 'تغییر', 'دلیل'],
      rows: [
        ['کریمی', '۱۴۰۵/۱۰/۱۰ ۱۰:۰۰', 'تغییر شرایط تسویه', 'مشتری چک داد'],
        ['فرهادی', '۱۴۰۵/۱۰/۱۰ ۰۹:۰۰', 'ثبت شرایط تسویه', '-'],
      ],
    });
  });

  // Finance area 7.
  describe('returns', () => {
    /** Wholly of pro-formas: it has a page only for its returns. */
    const OF_PROFORMAS: AppInvoiceDetail = {
      ...INVOICE_WITHOUT_TERMS,
      amount: 0,
      canSaveTerms: false,
      flags: ['undecided-return'],
      returns: [UNDECIDED_RETURN],
    };

    it('says what was returned of it and its status, leading to the customer’s account', async () => {
      const { region, accountLinks } = await loaded({
        ...INVOICE_WITH_TERMS,
        returns: [UNDECIDED_RETURN, { ...DECIDED_RETURN, detailCode: null }, LOST_RETURN],
      });

      const returns = region('مرجوعی‌ها');
      expect([...(returns?.querySelectorAll('li') ?? [])].map(text)).toEqual([
        'مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال) · تعیین‌تکلیف‌نشده',
        'مرجوعی: 7790 (۵٬۰۰۰٬۰۰۰ ریال) · تعیین‌شده',
        'مرجوعی: ret-7700-1 (در نوسا یافت نشد) · تعیین‌شده',
      ]);
      expect(accountLinks(returns)).toEqual([
        ['مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال)', '/finance/customer-accounts/02%2F1%2F002'],
        ['مرجوعی: ret-7700-1 (در نوسا یافت نشد)', '/finance/customer-accounts/02%2F1%2F002'],
      ]);
    });

    it('has no returns section without one', async () => {
      const { region } = await loaded(INVOICE_WITH_TERMS);

      expect(region('مرجوعی‌ها')).toBeUndefined();
    });

    it('asks no terms of an invoice wholly of pro-formas, and shows no empty section for them', async () => {
      const { root, region, button } = await loaded(OF_PROFORMAS);

      expect(text(root)).toContain(
        'همه این فاکتور از پیش‌فاکتور صادر شده است؛ شرایط تسویه و تعهدات آن در صفحه پیش‌فاکتور است.',
      );
      expect(region('شرایط تسویه')).toBeUndefined();
      expect(region('تعهدات')).toBeUndefined();
      expect(button('ثبت شرایط تسویه')).toBeUndefined();
      expect(text(region('هشدارها'))).toContain('مرجوعی تعیین‌تکلیف‌نشده');
    });

    describe('that Nosa no longer has', () => {
      const LOST: AppInvoiceDetail = { ...OF_PROFORMAS, inNosa: false, amount: null };
      const SENTENCE =
        'این فاکتور در نوسا یافت نشد. مرجوعی‌های آن از پیش‌فاکتور است؛ شرایط تسویه و تعهدات را در صفحه پیش‌فاکتور ببینید.';

      it('asks no terms where every return is of a pro-forma, claiming no more than it knows', async () => {
        const { root, region } = await loaded(LOST);

        expect(text(root)).toContain(SENTENCE);
        expect(text(root)).not.toContain('همه این فاکتور');
        expect(region('شرایط تسویه')).toBeUndefined();
        expect(region('تعهدات')).toBeUndefined();
      });

      it.each([
        ['a return of no pro-forma', [UNDECIDED_RETURN, { ...DECIDED_RETURN, proforma: null }]],
        ['no return', []],
      ])('keeps its sections with %s', async (_, returns) => {
        const { root, region } = await loaded({ ...LOST, returns });

        expect(text(root)).not.toContain(SENTENCE);
        expect(region('شرایط تسویه')).toBeDefined();
      });
    });

    it('keeps the terms of an invoice Nosa has since tied wholly to pro-formas', async () => {
      const { region } = await loaded({ ...INVOICE_WITH_TERMS, amount: 0, canSaveTerms: false });

      expect(region('شرایط تسویه')).toBeDefined();
      expect(region('تعهدات')).toBeDefined();
    });

    it('says a decided return holds the terms in place', async () => {
      const { root } = await loaded({
        ...INVOICE_WITH_TERMS,
        canSaveTerms: false,
        canRemoveTerms: false,
        returns: [DECIDED_RETURN],
      });

      expect(text(root.querySelector('.terms-locked'))).toContain(
        'برای این فاکتور مرجوعی تعیین تکلیف شده است',
      );
    });
  });

  it('has no warnings region without a warning', async () => {
    const { region } = await loaded(INVOICE_WITH_TERMS);

    expect(region('هشدارها')).toBeUndefined();
  });

  it('says what each warning means and how it is fixed, an open pro-forma last', async () => {
    const { region } = await loaded({
      ...INVOICE_WITH_TERMS,
      flags: [
        'invoice-mismatch',
        'customer-mismatch',
        'no-detail-code',
        'bounced-cheque',
        'bounced-cheque-awaiting',
      ],
      openProformas: [{ proformaReference: 'k-1', proformaNumber: '1405090801', amount: 30000000 }],
    });

    const items = [...region('هشدارها')!.querySelectorAll('li')].map(text);
    expect(items).toHaveLength(6);
    expect(items[0]).toMatch(/^مغایرت فاکتور : شرایط تسویه با فاکتور نوسا نمی‌خواند/);
    expect(items[1]).toMatch(/^مغایرت مشتری : /);
    expect(items[2]).toMatch(/^مشتری بدون کد تفصیلی : /);
    expect(items[3]).toMatch(/^چک برگشتی : /);
    expect(items[4]).toMatch(/^چک برگشتی در انتظار وصول : /);
    expect(items[5]).toContain('هنوز کامل فاکتور نشده است: 1405090801 (۳۰٬۰۰۰٬۰۰۰ ریال).');
  });

  it('reads the invoice again once its terms are removed, and takes focus to the heading', async () => {
    const { button, httpMock, fixture, root } = await loaded(INVOICE_WITH_TERMS);

    button('حذف شرایط تسویه')!.click();
    await fixture.whenStable();
    const reason = document.querySelector<HTMLTextAreaElement>('mat-dialog-container textarea')!;
    reason.value = 'اشتباه ثبت شد';
    reason.dispatchEvent(new Event('input'));
    dialogButton('ثبت')!.click();
    await fixture.whenStable();
    httpMock
      .expectOne(`${URL}/settlement-terms-removal`)
      .flush(null, { status: 204, statusText: 'No Content' });
    (await reread(httpMock)).flush(INVOICE_WITHOUT_TERMS);
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(button('ثبت شرایط تسویه')).toBeDefined();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(root.querySelector('h1')).toBe(root.querySelector('h1:focus') ?? 'not focused');
  });

  it('opens the terms dialog titled as its button, and reads again when it was overtaken', async () => {
    const { button, httpMock, fixture } = await loaded(INVOICE_WITHOUT_TERMS);

    button('ثبت شرایط تسویه')!.click();
    await fixture.whenStable();
    expect(text(document.querySelector('mat-dialog-container h2'))).toBe('ثبت شرایط تسویه');
    dialogButton('کل مبلغ در تاریخ فاکتور')!.click();
    await fixture.whenStable();
    dialogButton('ثبت')!.click();
    await fixture.whenStable();
    httpMock
      .expectOne(`${URL}/settlement-terms`)
      .flush(
        { type: 'https://my-api-doc.dev/problems/sales-invoice-amount-changed', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    (await reread(httpMock)).flush(INVOICE_WITHOUT_TERMS);
    await fixture.whenStable();

    expect(document.querySelector('mat-dialog-container [role="alert"]')).not.toBeNull();
    dialogButton('انصراف')!.click();
    await fixture.whenStable();
  });

  it('reads again behind the open dialog when something was paid meanwhile', async () => {
    const { button, httpMock, fixture, root } = await loaded(INVOICE_WITH_TERMS);

    button('حذف شرایط تسویه')!.click();
    await fixture.whenStable();
    const reason = document.querySelector<HTMLTextAreaElement>('mat-dialog-container textarea')!;
    reason.value = 'اشتباه ثبت شد';
    reason.dispatchEvent(new Event('input'));
    dialogButton('ثبت')!.click();
    await fixture.whenStable();
    httpMock.expectOne(`${URL}/settlement-terms-removal`).flush(
      {
        type: 'https://my-api-doc.dev/problems/obligation-settled',
        status: 409,
        obligations: ['قسط 1 فاکتور 10800'],
      },
      { status: 409, statusText: 'Conflict' },
    );
    (await reread(httpMock)).flush(PAID);
    await fixture.whenStable();

    expect(root.querySelector('.terms-locked')).not.toBeNull();
    expect(text(document.querySelector('mat-dialog-container [role="alert"]'))).toContain(
      'تعهد «قسط 1 فاکتور 10800» تسویه شده است',
    );
    dialogButton('انصراف')!.click();
    await fixture.whenStable();
  });

  it('is the not-found page for an invoice there is no such thing as', async () => {
    const { root, httpMock, fixture } = setUp();
    httpMock
      .expectOne(URL)
      .flush(
        { type: 'https://my-api-doc.dev/problems/sales-invoice-not-found', status: 404 },
        { status: 404, statusText: 'Not Found' },
      );
    await fixture.whenStable();

    expect(root.querySelector('app-not-found-page')).not.toBeNull();
  });

  it.each([
    ['https://my-api-doc.dev/problems/sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست.'],
    ['about:blank', 500, 'فاکتور بارگذاری نشد.'],
    ['about:blank', 403, 'شما دسترسی لازم برای مشاهده این بخش را ندارید.'],
  ])('says a failed read in an alert (%s, %d)', async (type, status, message) => {
    const { root, httpMock, fixture } = setUp();
    httpMock.expectOne(URL).flush({ type, status }, { status, statusText: 'x' });
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"] .error-banner__message'))).toBe(message);
    expect(root.querySelector('dl')).toBeNull();
  });
});
