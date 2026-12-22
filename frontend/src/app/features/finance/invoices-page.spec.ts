import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { InvoicesPage } from './invoices-page';

const URL = '/api/finance/invoices';

const FIRST = {
  reference: 'inv-10801',
  inNosa: true,
  number: '10801',
  date: '2026-12-25',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  amount: 10000000,
  totalAmount: 30000000,
  status: 'without-terms',
  stillOwed: null,
  flags: [],
};
const SECOND = {
  ...FIRST,
  reference: 'inv-10800',
  number: '10800',
  date: '2026-12-24',
  customer: { detailCode: '02/5/700', name: 'پناهنده' },
  amount: 50000000,
  totalAmount: 50000000,
};
const PAID = {
  ...SECOND,
  reference: 'inv-10790',
  number: '10790',
  status: 'with-terms',
  stillOwed: 45000000,
  flags: ['customer-mismatch', 'bounced-cheque'],
};
/** Dropped from Nosa with its terms in force: nothing of it is known but its reference. */
const GONE = {
  reference: 'inv-10700',
  inNosa: false,
  number: null,
  date: null,
  customer: null,
  amount: null,
  totalAmount: null,
  status: 'with-terms',
  stillOwed: 7000000,
  flags: ['invoice-mismatch'],
};
const ALL = [FIRST, SECOND, PAID, GONE];

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(InvoicesPage);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;
  const table = () => root.querySelector('table[aria-label="فاکتورهای بدون پیش‌فاکتور"]');
  return {
    fixture,
    root,
    httpMock: TestBed.inject(HttpTestingController),
    table,
    headers: () => [...(table()?.querySelectorAll('thead th') ?? [])].map(text),
    rows: () =>
      [...(table()?.querySelectorAll('tbody tr') ?? [])].map((row) =>
        [...row.querySelectorAll('td')].map(text),
      ),
    filter: () =>
      TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatSelectHarness.with({ ancestor: '.status-filter' }),
      ),
    async search(query: string) {
      const input = root.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
  };
}

async function answered(items: object[] = ALL) {
  const page = setUp();
  page.httpMock.expectOne({ method: 'GET', url: URL }).flush({ items });
  await page.fixture.whenStable();
  return page;
}

describe('InvoicesPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is headed «فاکتورهای بدون پیش‌فاکتور», a progress bar while it loads', async () => {
    const { root, httpMock, fixture, table } = setUp();

    expect(text(root.querySelector('h1'))).toBe('فاکتورهای بدون پیش‌فاکتور');
    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(table()).toBeNull();

    httpMock.expectOne(URL).flush({ items: ALL });
    await fixture.whenStable();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('opens on the invoices without terms, «-» for what they have not', async () => {
    const { headers, rows, filter } = await answered();

    expect(headers()).toEqual([
      'شماره',
      'تاریخ',
      'مشتری',
      'مبلغ بدون پیش‌فاکتور',
      'باقی‌مانده',
      'وضعیت',
      'هشدار',
    ]);
    expect(await (await filter()).getValueText()).toBe('بدون شرایط تسویه');
    expect(rows()).toEqual([
      ['10801', '۱۴۰۵/۱۰/۰۴', 'الکتریک پارس', '۱۰٬۰۰۰٬۰۰۰', '-', 'بدون شرایط تسویه', '-'],
      ['10800', '۱۴۰۵/۱۰/۰۳', 'پناهنده', '۵۰٬۰۰۰٬۰۰۰', '-', 'بدون شرایط تسویه', '-'],
    ]);
  });

  it('shows those with terms, one Nosa dropped included, with what they owe and their warnings', async () => {
    const { rows, filter, fixture, root } = await answered();

    await (await filter()).clickOptions({ text: 'دارای شرایط تسویه' });
    await fixture.whenStable();

    expect(rows().map((row) => row.slice(0, 6))).toEqual([
      ['10790', '۱۴۰۵/۱۰/۰۳', 'پناهنده', '۵۰٬۰۰۰٬۰۰۰', '۴۵٬۰۰۰٬۰۰۰', 'دارای شرایط تسویه'],
      ['-', '-', '-', '-', '۷٬۰۰۰٬۰۰۰', 'دارای شرایط تسویه'],
    ]);
    expect(
      [...root.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('li')].map(text),
      ),
    ).toEqual([['مغایرت مشتری', 'چک برگشتی'], ['مغایرت فاکتور']]);
  });

  it('shows every invoice under «همه», each row holding one link to its page', async () => {
    const { root, filter, fixture } = await answered();

    await (await filter()).clickOptions({ text: 'همه' });
    await fixture.whenStable();

    const links = [...root.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('a')].map((link) => link.getAttribute('href')),
    );
    expect(links).toEqual([
      ['/finance/invoices/inv-10801'],
      ['/finance/invoices/inv-10800'],
      ['/finance/invoices/inv-10790'],
      ['/finance/invoices/inv-10700'],
    ]);
    // «-» names nothing, so a dropped invoice's link says which one it is.
    expect(root.querySelector('a[href$="inv-10700"]')?.getAttribute('aria-label')).toBe(
      'فاکتور inv-10700',
    );
  });

  it('says how much still needs terms, whatever is searched or chosen', async () => {
    const { root, search } = await answered();
    const summary = '۲ فاکتور بدون شرایط تسویه، به مبلغ ۶۰٬۰۰۰٬۰۰۰ ریال';

    expect(text(root)).toContain(summary);
    await search('پناهنده');
    expect(text(root)).toContain(summary);
  });

  it('narrows by number, customer or detail code in either digits', async () => {
    const { root, rows, search } = await answered();
    expect(text(root.querySelector('app-table-search mat-label'))).toBe(
      'جستجوی شماره، مشتری یا کد تفصیلی',
    );

    await search('۰۲/۵/۷۰۰');

    expect(rows().map(([number]) => number)).toEqual(['10800']);
  });

  it('says «فاکتوری یافت نشد.» in a paragraph for none, and clears a search that found none', async () => {
    const { root, rows, search, fixture } = await answered();

    await search('تهران');
    const messages = [...root.querySelectorAll('p')].map(text);
    expect(messages).toContain('فاکتوری یافت نشد.');

    [...root.querySelectorAll('button')].find((b) => text(b) === 'پاک کردن جستجو')!.click();
    await fixture.whenStable();
    expect(rows()).toHaveLength(2);
  });

  it('says so in a paragraph when no invoice is without a pro-forma', async () => {
    const { root } = await answered([]);

    expect([...root.querySelectorAll('p')].map(text)).toContain('فاکتوری یافت نشد.');
  });

  it.each([
    ['https://my-api-doc.dev/problems/sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست.'],
    ['about:blank', 500, 'فهرست فاکتورهای بدون پیش‌فاکتور بارگذاری نشد.'],
  ])('says a failed read in an alert (%s)', async (type, status, message) => {
    const { root, httpMock, fixture, table } = setUp();
    httpMock.expectOne(URL).flush({ type, status }, { status, statusText: 'x' });
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"] .error-banner__message'))).toBe(message);
    expect(table()).toBeNull();
  });
});
