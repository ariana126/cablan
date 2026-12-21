import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { CustomerAccountsPage } from './customer-accounts-page';

const LIST_URL = '/api/finance/customer-accounts';

/** The Gherkin's three customers, as `GET /api/finance/customer-accounts` answers them. */
const ACCOUNTS = [
  {
    detailCode: '02/1/001',
    name: 'بازرگانی آرین سیم',
    unallocated: 0,
    creditBalance: 0,
    firmOutstanding: 0,
    flags: [],
  },
  {
    detailCode: '02/1/002',
    name: 'الکتریک پارس',
    unallocated: 15000000,
    creditBalance: 0,
    firmOutstanding: 10000000,
    flags: ['unallocated-receipt', 'customer-mismatch'],
  },
  {
    detailCode: '02/5/700',
    name: null,
    unallocated: 5000000,
    creditBalance: 2000000,
    firmOutstanding: 0,
    flags: ['unallocated-receipt'],
  },
];

function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(CustomerAccountsPage);
  TestBed.inject(ApplicationRef).tick();
  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

async function loaded(body: object = { items: ACCOUNTS }) {
  const context = setUp();
  context.httpMock.expectOne({ method: 'GET', url: LIST_URL }).flush(body);
  await context.fixture.whenStable();
  return context;
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function table(root: HTMLElement) {
  const element = root.querySelector('table[aria-label="حساب‌های مشتریان"]');
  return {
    element,
    headers: [...(element?.querySelectorAll('thead th') ?? [])].map(text),
    rows: [...(element?.querySelectorAll('tbody tr') ?? [])].map((row) =>
      [...row.querySelectorAll('td')].map(text),
    ),
  };
}

describe('CustomerAccountsPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('heads the page «حساب‌های مشتریان» and shows a progress bar while the list loads', async () => {
    const { root, httpMock, fixture } = setUp();

    expect(text(root.querySelector('h1'))).toBe('حساب‌های مشتریان');
    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();

    httpMock.expectOne(LIST_URL).flush({ items: ACCOUNTS });
    await fixture.whenStable();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('lists each account in the contract’s columns, amounts grouped, flags joined, «-» for none', async () => {
    const { root } = await loaded();

    expect(table(root).headers).toEqual([
      'کد تفصیلی',
      'مشتری',
      'دریافت تخصیص‌نیافته',
      'اعتبار حساب',
      'تعهد قطعی باقی‌مانده',
      'هشدار',
    ]);
    expect(table(root).rows).toEqual([
      ['02/1/001', 'بازرگانی آرین سیم', '۰', '۰', '۰', '-'],
      [
        '02/1/002',
        'الکتریک پارس',
        '۱۵٬۰۰۰٬۰۰۰',
        '۰',
        '۱۰٬۰۰۰٬۰۰۰',
        'دریافت تخصیص‌نیافته، مغایرت مشتری',
      ],
      ['02/5/700', '02/5/700', '۵٬۰۰۰٬۰۰۰', '۲٬۰۰۰٬۰۰۰', '۰', 'دریافت تخصیص‌نیافته'],
    ]);
  });

  it('links each customer to its account, the code encoded as one segment', async () => {
    const { root } = await loaded();

    const links = [...root.querySelectorAll<HTMLAnchorElement>('table a')];
    expect(links.map(text)).toEqual(['بازرگانی آرین سیم', 'الکتریک پارس', '02/5/700']);
    expect(links[1].getAttribute('href')).toBe('/finance/customer-accounts/02%2F1%2F002');
  });

  it('says «حسابی یافت نشد.» in a paragraph when there is none', async () => {
    const { root } = await loaded({ items: [] });

    expect(table(root).element).toBeNull();
    expect([...root.querySelectorAll('p')].map(text)).toContain('حسابی یافت نشد.');
  });

  it('says Nosa is out of reach in an alert on a 503 `sales-data-unavailable`', async () => {
    const { root, httpMock, fixture } = setUp();
    httpMock.expectOne(LIST_URL).flush(
      {
        type: 'https://my-api-doc.dev/problems/sales-data-unavailable',
        title: 'Sales Data Unavailable',
        status: 503,
      },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"]'))).toContain('اطلاعات نوسا در دسترس نیست.');
    expect(table(root).element).toBeNull();
  });

  it('says the list did not load on any other failure', async () => {
    const { root, httpMock, fixture } = setUp();
    httpMock.expectOne(LIST_URL).flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"]'))).toContain(
      'فهرست حساب‌های مشتریان بارگذاری نشد.',
    );
  });
});
