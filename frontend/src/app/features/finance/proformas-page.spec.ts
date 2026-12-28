import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import {
  columnTexts,
  manyRecords,
  nextPage,
  numbers,
  paginator,
  resultCount,
} from '../../ui/paged-rows/testing/paged-list';
import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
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
    status: 'awaiting',
    approvalDate: null,
    flags: ['no-validity-date'],
    invoiceCount: 2,
  },
  {
    reference: 'k-2',
    number: '1405090801',
    date: '2026-11-29',
    validUntil: '2026-12-11',
    customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
    finalAmount: 165920000,
    status: 'approved',
    approvalDate: '2026-12-01',
    flags: [],
    invoiceCount: 0,
  },
];

/** One of every status the default «باز» leaves out, beside the open two. */
const EVERY_STATUS = [
  ...PROFORMAS,
  { ...PROFORMAS[0], reference: 'k-3', number: '1405090501', status: 'void', flags: [] },
  { ...PROFORMAS[0], reference: 'k-4', number: '1405090301', status: 'closed', flags: [] },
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
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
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

  it('says under its heading where each pro-forma’s invoices are', async () => {
    const root = await answered({ items: PROFORMAS });

    expect([...root.querySelectorAll('app-page-header p')].map(text)).toEqual([
      'پیش‌فاکتورهای فروش نوسا از تاریخ شروع مالی، جدیدترین در بالا. فاکتورهای صادرشده‌ی هر پیش‌فاکتور در صفحه‌ی همان پیش‌فاکتور است.',
    ]);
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
      'مبلغ نهایی (ریال)',
      'فاکتورها',
      'وضعیت',
      'هشدار',
    ]);
  });

  // A number titles each card, so `styles/_stacked-table.scss` shows «شماره» beside it.
  it('labels its card title on a phone', async () => {
    const root = await answered({ items: PROFORMAS });

    expect(table(root)?.classList).toContain('table--labelled-title');
  });

  it('lists each pro-forma in the order the API sends it, dates Jalali and amounts grouped', async () => {
    const root = await answered({ items: PROFORMAS });

    expect(rows(root)).toEqual([
      [
        '1405091401',
        '۱۴۰۵/۰۹/۱۴',
        'ثبت نشده',
        'بازرگانی آرین سیم',
        '02/1/001',
        '۱۶۸٬۵۲۰٬۰۰۰',
        '۲',
        'در انتظار تأیید',
        'اطلاعات ناقص: تاریخ اعتبار ثبت نشده',
      ],
      [
        '1405090801',
        '۱۴۰۵/۰۹/۰۸',
        '۱۴۰۵/۰۹/۲۰',
        'الکتریک پارس',
        '02/1/002',
        '۱۶۵٬۹۲۰٬۰۰۰',
        '-',
        'تأییدشده',
        '',
      ],
    ]);
  });

  // Both rows: between them a validity date and none, a count and none.
  it.each(PROFORMAS)(
    'ends the dates, amount and invoice count of $number under their headers',
    async (proforma) => {
      const root = await answered({ items: [proforma] });

      // «تاریخ»، «اعتبار تا»، «مبلغ نهایی (ریال)» and «فاکتورها».
      const figures = [false, true, true, false, false, true, true, false, false];
      expect(endAlignedColumns(table(root)!)).toEqual({ headers: figures, cells: figures });
    },
  );

  it('writes «-» as missing for a pro-forma with no invoice', async () => {
    const root = await answered({ items: [PROFORMAS[1]] });

    const cell = table(root)?.querySelector('td.mat-column-invoices');
    expect(text(cell?.querySelector('.cell-missing'))).toBe('-');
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

  it('links each number to its pro-forma’s page, the link named by the number alone', async () => {
    const root = await answered({ items: PROFORMAS });

    const link = table(root)?.querySelector<HTMLAnchorElement>('tbody tr td a');
    expect(text(link)).toBe('1405091401');
    expect(link?.getAttribute('href')).toBe('/finance/proformas/k-1');
  });

  it('lets the number link stand for its whole row, with a card arrow beside it', async () => {
    const root = await answered({ items: PROFORMAS });

    for (const row of table(root)!.querySelectorAll('tbody tr')) {
      expect(row.getAttribute('tabindex')).toBeNull();
      expect(row.querySelectorAll('a')).toHaveLength(1);
      const cell = row.querySelector('td.mat-column-number')!;
      expect(cell.querySelector('a.proforma-link')).not.toBeNull();
      const arrows = cell.querySelectorAll('mat-icon.proforma-chevron');
      expect(arrows).toHaveLength(1);
      expect(arrows[0].getAttribute('aria-hidden')).toBe('true');
      expect(arrows[0].closest('a')).toBeNull();
    }
    expect(rows(root).map((cells) => cells[0])).toEqual(['1405091401', '1405090801']);
  });

  it('shows every flag of a pro-forma as its own tag, in the API’s order', async () => {
    const root = await answered({
      items: [{ ...PROFORMAS[0], flags: ['expired', 'no-detail-code'] }],
    });

    const tags = [...(table(root)?.querySelectorAll('td.mat-column-flags li') ?? [])].map(text);
    expect(tags).toEqual(['منقضی', 'مشتری بدون کد تفصیلی']);
  });

  it('shows the two invoice flags as tags too', async () => {
    const root = await answered({
      items: [{ ...PROFORMAS[0], flags: ['invoice-to-convert', 'invoice-mismatch'] }],
    });

    const tags = [...(table(root)?.querySelectorAll('td.mat-column-flags li') ?? [])].map(text);
    expect(tags).toEqual(['فاکتور تبدیل‌نشده', 'مغایرت فاکتور']);
  });

  it('shows the two bounced-cheque flags as tags too', async () => {
    const root = await answered({
      items: [{ ...PROFORMAS[0], flags: ['bounced-cheque', 'bounced-cheque-awaiting'] }],
    });

    const tags = [...(table(root)?.querySelectorAll('td.mat-column-flags li') ?? [])].map(text);
    expect(tags).toEqual(['چک برگشتی', 'چک برگشتی در انتظار وصول']);
  });

  describe('the «وضعیت» filter', () => {
    async function choose(
      fixture: { whenStable(): Promise<unknown> },
      root: HTMLElement,
      label: string,
    ): Promise<string[]> {
      const field = [...root.querySelectorAll('mat-form-field')].find(
        (candidate) => text(candidate.querySelector('mat-label')) === 'وضعیت',
      );
      field?.querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
      await fixture.whenStable();
      const options = [...document.body.querySelectorAll<HTMLElement>('mat-option')];
      options.find((option) => text(option) === label)?.click();
      await fixture.whenStable();
      return options.map(text);
    }

    const shownNumbers = (root: HTMLElement) => rows(root).map((row) => row[0]);

    it('lists the open pro-formas by default — awaiting and approved', async () => {
      const root = await answered({ items: EVERY_STATUS });

      expect(shownNumbers(root)).toEqual(['1405091401', '1405090801']);
      expect(resultCount(root)).toBe('۲ نتیجه');
    });

    it('offers «باز», «همه» and each status, and «همه» lists every one', async () => {
      const { fixture, httpMock, root } = setUp();
      httpMock.expectOne('/api/finance/proformas').flush({ items: EVERY_STATUS });
      await fixture.whenStable();

      expect(await choose(fixture, root, 'همه')).toEqual([
        'باز',
        'همه',
        'در انتظار تأیید',
        'تأییدشده',
        'باطل',
        'مختومه',
      ]);
      expect(shownNumbers(root)).toEqual(['1405091401', '1405090801', '1405090501', '1405090301']);
      expect(resultCount(root)).toBe('۴ نتیجه');
    });

    it('narrows the list to one status', async () => {
      const { fixture, httpMock, root } = setUp();
      httpMock.expectOne('/api/finance/proformas').flush({ items: EVERY_STATUS });
      await fixture.whenStable();

      await choose(fixture, root, 'باطل');

      expect(shownNumbers(root)).toEqual(['1405090501']);
    });

    it('says none was found when no pro-forma has the chosen status', async () => {
      const { fixture, httpMock, root } = setUp();
      httpMock.expectOne('/api/finance/proformas').flush({ items: PROFORMAS });
      await fixture.whenStable();

      await choose(fixture, root, 'مختومه');

      expect(table(root)).toBeNull();
      expect([...root.querySelectorAll('p')].map(text)).toContain('پیش‌فاکتوری یافت نشد');
    });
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
