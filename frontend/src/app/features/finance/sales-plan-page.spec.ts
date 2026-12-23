import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { SalesPlanPage } from './sales-plan-page';
import { EMPTY_SALES_PLAN, SALES_PLAN } from './testing/sales-plan';

const PROBLEMS = 'https://my-api-doc.dev/problems';
const WAITING_SENTENCE =
  'این مبلغ پیش‌تر دریافت شده یا بابت مرجوعی به اعتبار مشتری آمده، ولی هنوز تعهدی را تسویه نکرده است. تا وقتی تخصیص نیابد، تعهد مربوط به آن هم در تراز می‌ماند.';
const GOODS_SENTENCE =
  'تسویه با کالا (مانند مس) هنوز از وصول نقدی جدا نشده و واریزی‌های بدون مشتری در این گزارش نیست.';
const NO_DECISIONS = 'موردی برای تعیین تکلیف نیست.';

const tick = () => TestBed.inject(ApplicationRef).tick();

const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function setUp() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });
  const fixture = TestBed.createComponent(SalesPlanPage);
  tick();
  const root = fixture.nativeElement as HTMLElement;
  const httpMock = TestBed.inject(HttpTestingController);
  /** The one read awaited, and the parameters it asks with. */
  const read = (): { request: TestRequest; params: Record<string, string | null> } => {
    const request = httpMock.expectOne((candidate) => candidate.url === '/api/finance/sales-plan');
    const { params } = request.request;
    return {
      request,
      params: Object.fromEntries(params.keys().map((key) => [key, params.get(key)])),
    };
  };
  return { fixture, root, httpMock, read };
}

type Page = ReturnType<typeof setUp>;

async function loaded(body: object = SALES_PLAN): Promise<Page> {
  const page = setUp();
  page.read().request.flush(body);
  await page.fixture.whenStable();
  return page;
}

function table(root: ParentNode, name: string) {
  const element = root.querySelector(`table[aria-label="${name}"]`);
  const rowsOf = (part: string) =>
    [...(element?.querySelectorAll(`${part} tr`) ?? [])].map((row) =>
      [...row.querySelectorAll('td, th')].map(text),
    );
  return { element, headers: rowsOf('thead')[0], rows: rowsOf('tbody'), footer: rowsOf('tfoot') };
}

const figures = (root: HTMLElement): HTMLButtonElement[] => [
  ...root.querySelectorAll<HTMLButtonElement>('table[aria-label="تراز فروش"] button'),
];

const progress = (root: HTMLElement) => root.querySelector('[role="progressbar"]');

function button(root: ParentNode, name: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find(
    (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
  );
  if (!found) {
    throw new Error(`no button «${name}»`);
  }
  return found;
}

const choosePeriod = (root: HTMLElement, name: string): void => {
  const group = root.querySelector('[role="radiogroup"][aria-label="دوره گزارش"]')!;
  [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    .find((radio) => text(radio) === name)!
    .click();
  tick();
};

async function pickDay({ fixture, root }: Page, bound: string, day: string): Promise<void> {
  button(root, `باز کردن تقویم ${bound}`).click();
  await fixture.whenStable();
  const calendars = document.body.querySelectorAll('mat-datepicker-content');
  const cell = [
    ...calendars[calendars.length - 1].querySelectorAll<HTMLElement>('.mat-calendar-body-cell'),
  ].find((candidate) => text(candidate) === day);
  cell!.click();
  tick();
}

async function chooseCustomer({ fixture }: Page, typed: string, option: RegExp): Promise<void> {
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const picker = await loader.getHarness(MatAutocompleteHarness);
  await picker.clear();
  await picker.enterText(typed);
  const [found] = await picker.getOptions({ text: option });
  // Not awaited: the choice starts a read, which holds stability until the spec answers it.
  void found.click();
  await vi.waitFor(() => {
    tick();
    if (progress(fixture.nativeElement as HTMLElement) === null) {
      throw new Error('nothing asked yet');
    }
  });
}

describe('SalesPlanPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 1405/10/01.
    vi.setSystemTime(new Date(2026, 11, 22, 10, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(MatDialog).closeAll();
    TestBed.inject(HttpTestingController).verify();
  });

  describe('the plan', () => {
    it('asks for the months, with nothing else chosen, and shows progress until they are in', async () => {
      const { fixture, root, read } = setUp();

      expect(text(root.querySelector('h1'))).toBe('تراز فروش');
      expect(progress(root)).not.toBeNull();
      const { request, params } = read();
      expect(params).toEqual({ by: 'month' });

      request.flush(SALES_PLAN);
      await fixture.whenStable();
      expect(progress(root)).toBeNull();
    });

    it('gives every period a row and the range its totals, «—» for zero', async () => {
      const { root } = await loaded();

      const plan = table(root, 'تراز فروش');
      expect(plan.headers).toEqual([
        'دوره',
        'وصول‌شده',
        'چک‌های دریافتی',
        'تعهد قطعی',
        'تعهد پیش‌بینی',
        'تخصیص‌نیافته',
      ]);
      expect(plan.rows).toEqual([
        ['دی ۱۴۰۵', '۲۵٬۰۰۰٬۰۰۰', '—', '—', '—', '۱۲٬۰۰۰٬۰۰۰'],
        ['بهمن ۱۴۰۵', '—', '۸٬۰۰۰٬۰۰۰', '۷٬۰۰۰٬۰۰۰', '۲۸٬۰۰۰٬۰۰۰', '۸٬۰۰۰٬۰۰۰'],
      ]);
      expect(plan.footer).toEqual([
        ['جمع', '۲۵٬۰۰۰٬۰۰۰', '۸٬۰۰۰٬۰۰۰', '۷٬۰۰۰٬۰۰۰', '۲۸٬۰۰۰٬۰۰۰', '۲۰٬۰۰۰٬۰۰۰'],
      ]);
    });

    it('makes a button of each figure above zero, never of an unallocated part or a total', async () => {
      const { root } = await loaded();

      expect(figures(root).map((figure) => figure.getAttribute('aria-label'))).toEqual([
        'وصول‌شده دی ۱۴۰۵: ۲۵٬۰۰۰٬۰۰۰ ریال',
        'چک‌های دریافتی بهمن ۱۴۰۵: ۸٬۰۰۰٬۰۰۰ ریال',
        'تعهد قطعی بهمن ۱۴۰۵: ۷٬۰۰۰٬۰۰۰ ریال',
        'تعهد پیش‌بینی بهمن ۱۴۰۵: ۲۸٬۰۰۰٬۰۰۰ ریال',
      ]);
      expect(text(figures(root)[0])).toBe('۲۵٬۰۰۰٬۰۰۰');
    });

    it('pages a long range, its totals still the whole range’s', async () => {
      const day = (index: number) => {
        const iso = new Date(Date.UTC(2026, 11, 22 + index)).toISOString().slice(0, 10);
        return { ...EMPTY_SALES_PLAN.rows[0], from: iso, to: iso, firm: 1000 };
      };
      const { root, fixture } = await loaded({
        ...EMPTY_SALES_PLAN,
        by: 'day',
        rows: Array.from({ length: 30 }, (_, index) => day(index)),
        totals: { ...EMPTY_SALES_PLAN.totals, firm: 30000 },
      });
      const total = [['جمع', '—', '—', '۳۰٬۰۰۰', '—', '—']];

      expect(table(root, 'تراز فروش').rows).toHaveLength(20);
      expect(table(root, 'تراز فروش').rows[0][0]).toBe('۱۴۰۵/۱۰/۰۱');
      expect(table(root, 'تراز فروش').footer).toEqual(total);

      root.querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!.click();
      await fixture.whenStable();

      expect(table(root, 'تراز فروش').rows).toHaveLength(10);
      expect(table(root, 'تراز فروش').footer).toEqual(total);
    });

    it('says what waits, what is missing and how far the data goes', async () => {
      const { root } = await loaded();

      expect(text(root)).toContain('تخصیص‌نیافته: ۲۰٬۰۰۰٬۰۰۰ ریال');
      expect(text(root)).toContain('اعتبار مصرف‌نشده: ۷٬۰۰۰٬۰۰۰ ریال');
      expect(text(root)).toContain(WAITING_SENTENCE);
      expect(text(root)).toContain(
        '۸۸ فاکتور به مبلغ ۱٬۷۷۰٬۳۷۹٬۸۱۵٬۷۱۰ ریال شرایط تسویه ندارد و در تعهد قطعی نیامده است.',
      );
      const toInvoices = root.querySelectorAll('a[href="/finance/invoices"]');
      expect([...toInvoices].map(text)).toEqual(['۸۸ فاکتور به مبلغ ۱٬۷۷۰٬۳۷۹٬۸۱۵٬۷۱۰ ریال']);
      expect(text(root)).toContain(GOODS_SENTENCE);
      expect(text(root)).toContain('داده‌های تراز تا ۱۴۰۵/۱۲/۰۵ ادامه دارد.');
    });

    it('drops each sentence that has nothing to say, but always the one on goods', async () => {
      const { root } = await loaded(EMPTY_SALES_PLAN);

      expect(text(root)).not.toContain(WAITING_SENTENCE);
      expect(text(root)).not.toContain('اعتبار مصرف‌نشده');
      expect(text(root)).not.toContain('شرایط تسویه ندارد');
      expect(root.querySelector('a[href="/finance/invoices"]')).toBeNull();
      expect(text(root)).not.toContain('ادامه دارد');
      expect(text(root)).toContain(GOODS_SENTENCE);
    });

    it('explains waiting credit even with nothing unallocated', async () => {
      const { root } = await loaded({
        ...EMPTY_SALES_PLAN,
        waiting: { unallocated: 0, credit: 7000000 },
      });

      expect(text(root)).toContain(WAITING_SENTENCE);
    });

    it('is silent when the data ends with the range', async () => {
      const { root } = await loaded({ ...SALES_PLAN, dataUntil: SALES_PLAN.to });

      expect(text(root)).not.toContain('ادامه دارد');
    });
  });

  describe('what needs a decision', () => {
    it('lists each item, the kinds counted and totalled above', async () => {
      const { root } = await loaded();

      const decisions = table(root, 'نیازمند تعیین تکلیف');
      expect(decisions.headers).toEqual(['نوع', 'مشتری', 'شرح', 'سررسید', 'مبلغ']);
      expect(decisions.rows).toEqual([
        [
          'تعهد قطعی سررسیدگذشته',
          'الکتریک پارس',
          'پیش‌پرداخت · 1405090801',
          '۱۴۰۵/۰۹/۱۵',
          '۳۰٬۰۰۰٬۰۰۰',
        ],
        ['تعهد قطعی سررسیدگذشته', '02/1/009', 'قسط 1 · 1405090802', '۱۴۰۵/۰۹/۱۶', '۱٬۰۰۰٬۰۰۰'],
        ['چک برگشتی', 'الکتریک پارس', 'چک 594300', '۱۴۰۵/۱۰/۰۵', '۶٬۰۰۰٬۰۰۰'],
        ['پیش‌فاکتور یافت نشد', 'نامشخص', 'پیش‌فاکتور 20-1405080001', '—', '۴٬۰۰۰٬۰۰۰'],
        ['مغایرت فاکتور', 'پناهنده', 'فاکتور 10800', '—', '۵۰٬۰۰۰٬۰۰۰'],
      ]);
      expect(text(root)).toContain('تعهد قطعی سررسیدگذشته: ۲ مورد، ۳۱٬۰۰۰٬۰۰۰ ریال');
      expect(text(root)).toContain('چک برگشتی: ۱ مورد، ۶٬۰۰۰٬۰۰۰ ریال');
      expect(text(root)).not.toContain(NO_DECISIONS);
    });

    it('leads to the pro-forma, the invoice, the customer’s account, or nowhere', async () => {
      const { root } = await loaded();

      const rows = table(root, 'نیازمند تعیین تکلیف').element!.querySelectorAll('tbody tr');
      expect([...rows].map((row) => row.querySelector('a')?.getAttribute('href'))).toEqual([
        '/finance/proformas/20-1405090801',
        '/finance/proformas/20-1405090802',
        '/finance/customer-accounts/02%2F1%2F002',
        undefined,
        '/finance/invoices/inv-10800',
      ]);
    });

    it('says so when there is nothing to decide', async () => {
      const { root } = await loaded(EMPTY_SALES_PLAN);

      expect(table(root, 'نیازمند تعیین تکلیف').element).toBeNull();
      expect(text(root)).toContain(NO_DECISIONS);
    });
  });

  describe('a figure', () => {
    it('opens its own period’s records from the answer on screen, adding up to it', async () => {
      const { root, fixture, httpMock } = await loaded();

      figures(root)[0].click();
      await fixture.whenStable();

      httpMock.expectNone(() => true);
      const dialog = document.querySelector('[role="dialog"]')!;
      const title = document.getElementById(dialog.getAttribute('aria-labelledby')!);
      expect(text(title)).toBe('وصول‌شده · دی ۱۴۰۵');
      expect(table(dialog, 'جزئیات').rows.map((row) => row[2])).toEqual([
        'واریز به ملی 6007',
        'واریز به ملت',
      ]);
      expect(text(dialog)).toContain(`جمع ${text(figures(root)[0])} ریال`);
    });

    it('is disabled while another choice loads, the previous plan still on screen', async () => {
      const { root, fixture, read } = await loaded();

      choosePeriod(root, 'روزانه');

      expect(progress(root)).not.toBeNull();
      expect(figures(root)).toHaveLength(4);
      expect(figures(root).every((figure) => figure.disabled)).toBe(true);
      read().request.flush({ ...SALES_PLAN, by: 'day' });
      await fixture.whenStable();
      expect(figures(root).some((figure) => figure.disabled)).toBe(false);
    });
  });

  describe('the filters', () => {
    it('reads a day at a time once «روزانه» is chosen, letting the range go', async () => {
      const page = await loaded();
      await pickDay(page, 'از تاریخ', '۱۰');
      page.read().request.flush(SALES_PLAN);
      await page.fixture.whenStable();

      choosePeriod(page.root, 'روزانه');

      const { request, params } = page.read();
      expect(params).toEqual({ by: 'day' });
      request.flush(SALES_PLAN);
      await page.fixture.whenStable();
    });

    it('sends each date picked as a calendar day, and none once the range is cleared', async () => {
      const page = await loaded();

      await pickDay(page, 'از تاریخ', '۱۰');
      const first = page.read();
      expect(first.params).toEqual({ by: 'month', from: '2026-12-31' });
      first.request.flush(SALES_PLAN);
      await page.fixture.whenStable();

      await pickDay(page, 'تا تاریخ', '۲۰');
      const second = page.read();
      expect(second.params).toEqual({ by: 'month', from: '2026-12-31', to: '2027-01-10' });
      second.request.flush(SALES_PLAN);
      await page.fixture.whenStable();

      button(page.root, 'پاک کردن بازه').click();
      tick();
      const cleared = page.read();
      expect(cleared.params).toEqual({ by: 'month' });
      cleared.request.flush(SALES_PLAN);
      await page.fixture.whenStable();
    });

    it('asks nothing of a range that ends before it starts, and shows no plan for it', async () => {
      const page = await loaded();
      await pickDay(page, 'از تاریخ', '۲۰');
      page.read().request.flush(SALES_PLAN);
      await page.fixture.whenStable();

      await pickDay(page, 'تا تاریخ', '۵');
      await page.fixture.whenStable();

      page.httpMock.expectNone(() => true);
      expect(text(page.root.querySelector('mat-error'))).toBe(
        'پایان بازه نباید پیش از آغاز آن باشد.',
      );
      expect(table(page.root, 'تراز فروش').element).toBeNull();
      expect(table(page.root, 'نیازمند تعیین تکلیف').element).toBeNull();
    });

    it('finds a customer by detail code, shows the name alone, and goes back to every customer', async () => {
      const page = await loaded();
      const box = page.root.querySelector<HTMLInputElement>('app-searchable-select input')!;
      expect(box.placeholder).toBe('همه مشتریان');

      await chooseCustomer(page, '02/5/700', /^پناهنده/);
      const one = page.read();
      expect(one.params).toEqual({ by: 'month', detailCode: '02/5/700' });
      one.request.flush(SALES_PLAN);
      await page.fixture.whenStable();
      expect(box.value).toBe('پناهنده');

      await chooseCustomer(page, 'همه', /^همه مشتریان$/);
      const every = page.read();
      expect(every.params).toEqual({ by: 'month' });
      every.request.flush(SALES_PLAN);
      await page.fixture.whenStable();
      expect(box.value).toBe('');
    });

    it('drops the answer to an earlier choice for the later one’s', async () => {
      const { root, fixture, read } = await loaded();
      choosePeriod(root, 'روزانه');
      const earlier = read().request;

      choosePeriod(root, 'ماهانه');
      expect(earlier.cancelled).toBe(true);
      const later = read();
      expect(later.params).toEqual({ by: 'month' });
      later.request.flush(EMPTY_SALES_PLAN);
      await fixture.whenStable();

      expect(figures(root)).toHaveLength(0);
    });
  });

  describe('a failed read', () => {
    async function refused(status: number, type: string): Promise<Page> {
      const page = await loaded();
      choosePeriod(page.root, 'روزانه');
      page.read().request.flush({ type, title: '', status }, { status, statusText: 'refused' });
      await page.fixture.whenStable();
      return page;
    }

    it('says Nosa is out of reach and nothing else, and reads again on demand', async () => {
      const { root, fixture, read } = await refused(503, `${PROBLEMS}/sales-data-unavailable`);

      expect(text(root.querySelector('[role="alert"]'))).toContain('اطلاعات نوسا در دسترس نیست.');
      expect(root.querySelector('table')).toBeNull();
      expect(root.querySelector('input')).toBeNull();
      expect(text(root)).not.toContain(GOODS_SENTENCE);

      button(root, 'تلاش دوباره').click();
      tick();
      expect(progress(root)).not.toBeNull();
      expect(root.querySelector('[role="alert"]')).toBeNull();
      const again = read();
      expect(again.params).toEqual({ by: 'day' });
      again.request.flush(SALES_PLAN);
      await fixture.whenStable();
      expect(table(root, 'تراز فروش').rows).toHaveLength(2);
    });

    it('says why a range was refused, the filters still there to correct it', async () => {
      const { root } = await refused(400, `${PROBLEMS}/sales-plan-range-too-long`);

      expect(text(root.querySelector('[role="alert"]'))).toBe(
        'بازه گزارش حداکثر 120 ماه یا 366 روز است.',
      );
      expect(root.querySelector('table')).toBeNull();
      expect(button(root, 'پاک کردن بازه')).toBeTruthy();
    });

    it('offers a retry for anything else', async () => {
      const { root } = await refused(500, 'about:blank');

      expect(text(root.querySelector('[role="alert"]'))).toContain('تراز فروش بارگذاری نشد.');
      expect(button(root, 'تلاش دوباره')).toBeTruthy();
    });
  });
});
