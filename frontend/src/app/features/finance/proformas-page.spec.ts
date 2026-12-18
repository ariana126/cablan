import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import {
  columnTexts,
  manyRecords,
  nextPage,
  numbers,
  paginator,
  resultCount,
} from '../../ui/paged-rows/testing/paged-list';
import { ProformasPage } from './proformas-page';

/** The Gherkin's two series-20 pro-formas, as `GET /api/finance/proformas` answers them. */
const PROFORMAS = [
  {
    reference: 'k-1',
    number: '1405091401',
    date: '2026-12-05',
    validUntil: null,
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 168520000,
  },
  {
    reference: 'k-2',
    number: '1405090801',
    date: '2026-11-29',
    validUntil: '2026-12-11',
    customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
    finalAmount: 165920000,
  },
];

/** The API's refusal when Nosa cannot be read. */
const SALES_DATA_UNAVAILABLE = {
  type: 'https://my-api-doc.dev/problems/sales-data-unavailable',
  title: 'Sales Data Unavailable',
  status: 503,
};

/** Creates the page and ticks once, so its read is dispatched but left unanswered. */
function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });

  const fixture = TestBed.createComponent(ProformasPage);
  TestBed.inject(ApplicationRef).tick();

  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

/** The table the acceptance suite reads: by role and name, then `thead th`, `tbody tr`, `td`. */
function table(root: HTMLElement): HTMLTableElement | null {
  return root.querySelector<HTMLTableElement>('table[aria-label="پیش‌فاکتورها"]');
}

function headers(root: HTMLElement): string[] {
  return [...(table(root)?.querySelectorAll('thead th') ?? [])].map(text);
}

function rows(root: HTMLElement): string[][] {
  return [...(table(root)?.querySelectorAll('tbody tr') ?? [])].map((row) =>
    [...row.querySelectorAll('td')].map(text),
  );
}

describe('ProformasPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  async function answered(
    body: object | null,
    init?: { status: number; statusText: string },
  ): Promise<HTMLElement> {
    const { fixture, httpMock, root } = setUp();
    httpMock.expectOne({ method: 'GET', url: '/api/finance/proformas' }).flush(body, init);
    await fixture.whenStable();
    return root;
  }

  it('heads the page with «پیش‌فاکتورها» as its one level-one heading', async () => {
    const root = await answered({ items: PROFORMAS });

    const headings = root.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(text(headings[0])).toBe('پیش‌فاکتورها');
  });

  it('shows a progress bar while the list loads, and removes it once it has answered', async () => {
    const { fixture, httpMock, root } = setUp();

    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(table(root)).toBeNull();

    httpMock.expectOne('/api/finance/proformas').flush({ items: PROFORMAS });
    await fixture.whenStable();

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('names its columns, in order', async () => {
    const root = await answered({ items: PROFORMAS });

    expect(headers(root)).toEqual([
      'شماره',
      'تاریخ',
      'اعتبار تا',
      'مشتری',
      'کد تفصیلی',
      'مبلغ نهایی',
    ]);
  });

  it('lists each pro-forma in the order the API sends it, dates Jalali and amounts grouped', async () => {
    const root = await answered({ items: PROFORMAS });

    expect(rows(root)).toEqual([
      ['1405091401', '۱۴۰۵/۰۹/۱۴', 'ثبت نشده', 'بازرگانی آرین سیم', '02/1/001', '۱۶۸٬۵۲۰٬۰۰۰'],
      ['1405090801', '۱۴۰۵/۰۹/۰۸', '۱۴۰۵/۰۹/۲۰', 'الکتریک پارس', '02/1/002', '۱۶۵٬۹۲۰٬۰۰۰'],
    ]);
  });

  // A customer key matching no detail account is listed, not dropped (area 1 will flag it).
  it('lists a pro-forma of an unknown customer as «نامشخص», with no detail code', async () => {
    const root = await answered({
      items: [{ ...PROFORMAS[0], customer: { detailCode: null, name: null } }],
    });

    const [row] = rows(root);
    expect(row[3]).toBe('نامشخص');
    expect(row[4]).toBe('—');
  });

  it('says «پیش‌فاکتوری یافت نشد» in a paragraph when there is none, and draws no table', async () => {
    const root = await answered({ items: [] });

    const paragraph = [...root.querySelectorAll('p')].find(
      (candidate) => text(candidate) === 'پیش‌فاکتوری یافت نشد',
    );
    expect(paragraph).toBeDefined();
    expect(table(root)).toBeNull();
  });

  it('says Nosa cannot be read, as an alert, when the API answers 503 sales-data-unavailable', async () => {
    const root = await answered(SALES_DATA_UNAVAILABLE, {
      status: 503,
      statusText: 'Service Unavailable',
    });

    expect(text(root.querySelector('[role="alert"]'))).toContain('اطلاعات نوسا در دسترس نیست');
    expect(table(root)).toBeNull();
    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  // Only Nosa's own refusal is worded as Nosa's: anything else is the app's ordinary load failure.
  it.each([
    ['a 503 of another kind', { type: 'about:blank', status: 503 }, 503],
    ['a 403', null, 403],
    ['a 404 (finance switched off mid-session)', null, 404],
    ['a 500', null, 500],
  ] as const)('says the list could not be loaded, as an alert, for %s', async (_, body, status) => {
    const root = await answered(body, { status, statusText: 'Error' });

    const alert = text(root.querySelector('[role="alert"]'));
    expect(alert).toContain('فهرست پیش‌فاکتورها بارگذاری نشد.');
    expect(alert).not.toContain('نوسا');
    expect(table(root)).toBeNull();
  });

  it('says the list could not be loaded when the network fails', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock.expectOne('/api/finance/proformas').error(new ProgressEvent('error'));
    await fixture.whenStable();

    const alert = text(root.querySelector('[role="alert"]'));
    expect(alert).toContain('فهرست پیش‌فاکتورها بارگذاری نشد.');
    expect(alert).not.toContain('نوسا');
  });

  it('reads the list again from the generic alert’s «تلاش دوباره»', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock
      .expectOne('/api/finance/proformas')
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await fixture.whenStable();

    [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')]
      .find((button) => text(button) === 'تلاش دوباره')
      ?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne('/api/finance/proformas').flush({ items: PROFORMAS });
    await fixture.whenStable();

    expect(rows(root)).toHaveLength(2);
  });

  it('reads the list again from the Nosa alert’s «تلاش دوباره»', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock
      .expectOne('/api/finance/proformas')
      .flush(SALES_DATA_UNAVAILABLE, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();

    const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find(
      (button) => text(button) === 'تلاش دوباره',
    );
    retry?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne('/api/finance/proformas').flush({ items: PROFORMAS });
    await fixture.whenStable();

    expect(rows(root)).toHaveLength(2);
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  describe('pages', () => {
    const MANY_RECORDS = manyRecords((n) => ({
      ...PROFORMAS[0],
      reference: `k-${n}`,
      number: `1405${n}`,
    }));
    const keys = (from: number, to: number) => numbers(from, to).map((n) => `1405${n}`);

    async function loadedWith(items: unknown[]) {
      const page = setUp();
      page.httpMock.expectOne({ method: 'GET', url: '/api/finance/proformas' }).flush({ items });
      await page.fixture.whenStable();
      return page;
    }

    it('shows the first 20 in the API’s order, and the rest on the next page', async () => {
      const { fixture, root } = await loadedWith(MANY_RECORDS);

      expect(columnTexts(root, 'number')).toEqual(keys(1, 20));

      await nextPage(fixture, root);

      expect(columnTexts(root, 'number')).toEqual(keys(21, 25));
    });

    it('counts every result', async () => {
      const { root } = await loadedWith(MANY_RECORDS);

      expect(resultCount(root)).toBe('۲۵ نتیجه');
    });

    it('has no paginator for 10 records', async () => {
      const { root } = await loadedWith(MANY_RECORDS.slice(0, 10));

      expect(paginator(root)).toBeNull();
    });
  });
});
