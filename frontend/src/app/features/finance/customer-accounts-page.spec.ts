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

function searchBox(root: HTMLElement): HTMLInputElement | null {
  return root.querySelector<HTMLInputElement>('input[type="search"]');
}

function paragraphs(root: HTMLElement): string[] {
  return [...root.querySelectorAll('p')].map(text);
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

  it('lets the customer link stand for its whole row, with a card arrow beside it', async () => {
    const { root } = await loaded();

    for (const row of table(root).element!.querySelectorAll('tbody tr')) {
      expect(row.getAttribute('tabindex')).toBeNull();
      expect(row.querySelectorAll('a')).toHaveLength(1);
      const cell = row.querySelector('td.mat-column-customer')!;
      expect(cell.querySelector('a.account-link')).not.toBeNull();
      const arrows = cell.querySelectorAll('mat-icon.account-chevron');
      expect(arrows).toHaveLength(1);
      expect(arrows[0].getAttribute('aria-hidden')).toBe('true');
      expect(arrows[0].closest('a')).toBeNull();
    }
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

  describe('its search', () => {
    async function searchable(body?: object) {
      const context = await loaded(body);
      const search = async (value: string) => {
        const input = searchBox(context.root)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await context.fixture.whenStable();
      };
      const codes = () => table(context.root).rows.map((row) => row[0]);
      return { ...context, search, codes };
    }

    it('narrows the list by part of the name in «جستجوی نام یا کد تفصیلی»', async () => {
      const { root, search, codes } = await searchable();
      expect(text(searchBox(root)?.labels?.[0])).toBe('جستجوی نام یا کد تفصیلی');

      await search('پارس');

      expect(codes()).toEqual(['02/1/002']);
      expect(text(root.querySelector('app-data-sheet [role="status"]'))).toBe('۱ نتیجه');
    });

    it('narrows by part of the detail code, Persian digits included', async () => {
      const { search, codes } = await searchable();

      await search('۰۲/۱');
      expect(codes()).toEqual(['02/1/001', '02/1/002']);

      await search('02/5');
      expect(codes()).toEqual(['02/5/700']);
    });

    it('searches only the name and the code', async () => {
      const { root, search, codes } = await searchable();

      await search('15000000');
      expect(table(root).element).toBeNull();
      expect(paragraphs(root)).toContain('حسابی با این نام یا کد تفصیلی یافت نشد.');

      await search('پارس ');
      expect(codes()).toEqual(['02/1/002']);
    });

    it('says no account matched and clears the search', async () => {
      const { root, fixture, search, codes } = await searchable();

      await search('تهران');
      expect(paragraphs(root)).toContain('حسابی با این نام یا کد تفصیلی یافت نشد.');
      expect(paragraphs(root)).toContain(
        'املای نام را بررسی کنید یا بخشی از کد تفصیلی را جستجو کنید.',
      );
      expect(paragraphs(root)).not.toContain('حسابی یافت نشد.');

      [...root.querySelectorAll('button')]
        .find((button) => text(button) === 'پاک کردن جستجو')!
        .click();
      await fixture.whenStable();

      expect(codes()).toEqual(['02/1/001', '02/1/002', '02/5/700']);
      expect(searchBox(root)?.value).toBe('');
    });

    it('returns to the first page on a new search', async () => {
      const items = Array.from({ length: 30 }, (_, index) => ({
        ...ACCOUNTS[0],
        detailCode: `02/9/${String(index + 1).padStart(3, '0')}`,
        name: `مشتری ${index + 1}`,
      }));
      const { root, fixture, search, codes } = await searchable({ items });
      root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')!.click();
      await fixture.whenStable();
      expect(codes()[0]).toBe('02/9/021');

      // Matches all 30, so page 2 still exists: only restarting explains the first page.
      await search('02/9/0');

      expect(codes()[0]).toBe('02/9/001');
    });
  });

  it('offers no search while loading or for an empty list', async () => {
    const { root, httpMock, fixture } = setUp();
    expect(searchBox(root)).toBeNull();

    httpMock.expectOne(LIST_URL).flush({ items: [] });
    await fixture.whenStable();

    expect(searchBox(root)).toBeNull();
    expect(paragraphs(root)).toContain('حسابی یافت نشد.');
  });

  it('offers no search when Nosa is out of reach', async () => {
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

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(searchBox(root)).toBeNull();
  });
});
