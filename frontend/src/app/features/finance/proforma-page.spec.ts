import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { toIsoCalendarDate } from '../../core/date/calendar-date';
import { tehranToday } from '../../core/date/tehran-today';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { ProformaPage } from './proforma-page';
import { PROPOSAL } from './testing/conversion-proposal';
import { LOST_RETURN, UNDECIDED_RETURN } from './testing/return-part';

const DETAIL_URL = '/api/finance/proformas/20-1405090801';
const LINES_URL = `${DETAIL_URL}/lines`;
/** No lines, so that «اقلام» adds no table to what the page's other tests read. */
const NO_LINES = { items: [], total: 0 };

/** 1405090801 of the Gherkin, approved on 1405/09/12 and stepped back, then approved again. */
const PROFORMA = {
  reference: '20-1405090801',
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165920000,
  status: 'approved',
  approvalDate: '2026-12-03',
  flags: ['expires-soon'],
  allowedMoves: ['step-back', 'void', 'close'],
  history: [
    {
      move: 'step-back',
      fromStatus: 'approved',
      toStatus: 'awaiting',
      by: 'کریمی',
      // 1405/09/15 11:30 in Tehran.
      at: '2026-12-06T08:00:00.000Z',
      reason: 'تاریخ تأیید اشتباه ثبت شده بود',
      approvalDate: null,
    },
    {
      move: 'approve',
      fromStatus: 'awaiting',
      toStatus: 'approved',
      by: 'فرهادی',
      // 1405/09/12 10:00 in Tehran.
      at: '2026-12-03T06:30:00.000Z',
      reason: null,
      approvalDate: '2026-12-02',
    },
  ],
};

const AWAITING = {
  ...PROFORMA,
  status: 'awaiting',
  approvalDate: null,
  flags: ['no-validity-date', 'no-detail-code'],
  validUntil: null,
  customer: { detailCode: null, name: null },
  allowedMoves: ['approve', 'void'],
  history: [],
};

const problem = (type: string, status: number) => ({
  type: `https://my-api-doc.dev/problems/${type}`,
  title: type,
  status,
});

/** The pro-forma with area 2 filled in: two terms, two deliveries, an active and an out obligation. */
const SETTLED = {
  ...PROFORMA,
  version: 4,
  nosaPaymentMethod: '۳۰ درصد پیش پرداخت، الباقی چک',
  nosaDescription: null,
  flags: ['incomplete-terms'],
  settlementTerms: {
    terms: [
      {
        title: 'پیش‌پرداخت',
        prepayment: true,
        amountKind: 'percentage',
        amount: 30,
        resolvedAmount: 49776000,
        methods: ['cash'],
        dueBasis: 'after-approval',
        dueDate: null,
        dueDays: 3,
        deliveryNumber: null,
        dueOn: '2026-12-06',
      },
      {
        title: 'قسط 1',
        prepayment: false,
        amountKind: 'fixed',
        amount: 50000000,
        resolvedAmount: 50000000,
        methods: ['credit', 'cheque'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 30,
        deliveryNumber: 2,
        dueOn: null,
      },
    ],
    total: 99776000,
    finalAmount: 165920000,
    complete: false,
  },
  deliveries: [
    { number: 1, date: '2026-12-26', note: 'مرحله اول' },
    { number: 2, date: null, note: null },
  ],
  obligations: [
    {
      termTitle: 'پیش‌پرداخت',
      kind: 'forecast',
      amount: 40000000,
      dueDate: '2026-12-01',
      methods: ['cash'],
      state: 'out',
      outReason: 'terms-changed',
      outAt: '2026-12-04T08:00:00.000Z',
    },
    {
      termTitle: 'پیش‌پرداخت',
      kind: 'firm',
      amount: 49776000,
      dueDate: '2026-12-06',
      methods: ['cash'],
      state: 'active',
      outReason: null,
      outAt: null,
    },
  ],
};

function setUp() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideJalaliDateAdapter(),
    ],
  });
  const fixture = TestBed.createComponent(ProformaPage);
  fixture.componentRef.setInput('reference', '20-1405090801');
  TestBed.inject(ApplicationRef).tick();
  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

async function loaded(body: object = PROFORMA) {
  const page = setUp();
  page.httpMock.expectOne({ method: 'GET', url: DETAIL_URL }).flush(body);
  await answerLines(page.httpMock);
  await page.fixture.whenStable();
  return page;
}

/**
 * «اقلام» asks for its lines only once the page has the pro-forma, and a request in flight would
 * hold `whenStable()`: so it is waited for and answered first.
 */
async function answerLines(
  httpMock: HttpTestingController,
  status = 200,
  url = LINES_URL,
): Promise<void> {
  const request = await vi.waitFor(() => {
    TestBed.inject(ApplicationRef).tick();
    return httpMock.expectOne({ method: 'GET', url });
  });
  request.flush(status === 200 ? NO_LINES : null, {
    status,
    statusText: status === 200 ? 'OK' : 'Error',
  });
}

/** A flushed answer resolves the submission a macrotask later; then the view settles. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

/**
 * The page's re-read after a move: it starts once the dialog's answer has gone round (and, on a
 * close, after the dialog's exit), so it is awaited without `whenStable()` — which a resource in
 * flight would hold — then answered.
 */
async function rereadAnswered(
  httpMock: HttpTestingController,
  fixture: { whenStable(): Promise<unknown> },
  body: object,
): Promise<void> {
  const request = await vi.waitFor(() => {
    TestBed.inject(ApplicationRef).tick();
    return httpMock.expectOne({ method: 'GET', url: DETAIL_URL });
  });
  request.flush(body);
  await settle(fixture);
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

/** The `<dt>`/`<dd>` pairs of the facts panel, or of `scope` when given. */
function facts(root: HTMLElement, scope = '.facts-panel'): [string, string][] {
  const list = root.querySelector(`${scope} dl`);
  const terms = [...(list?.querySelectorAll('dt') ?? [])].map(text);
  const values = [...(list?.querySelectorAll('dd') ?? [])].map(text);
  return terms.map((term, index) => [term, values[index]]);
}

/** The region named by an `h2` holding exactly `name`. */
function region(root: HTMLElement, name: string): HTMLElement | null {
  const heading = [...root.querySelectorAll('h2')].find((h2) => text(h2) === name);
  const section = heading?.closest('section');
  return section?.getAttribute('aria-labelledby') === heading?.id ? (section ?? null) : null;
}

function tableIn(scope: ParentNode | null) {
  const table = scope?.querySelector('table');
  return {
    headers: [...(table?.querySelectorAll('thead th') ?? [])].map(text),
    rows: [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
      [...row.querySelectorAll('td')].map(text),
    ),
  };
}

function buttonNamed(scope: ParentNode, name: string): HTMLButtonElement | undefined {
  return [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => text(button) === name,
  );
}

function moveButtons(root: HTMLElement): string[] {
  return [...root.querySelectorAll('[role="group"][aria-label="تغییر وضعیت"] button')].map(text);
}

function history(root: HTMLElement) {
  const table = root.querySelector('table[aria-label="سابقه"]');
  return {
    headers: [...(table?.querySelectorAll('thead th') ?? [])].map(text),
    rows: [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
      [...row.querySelectorAll('td')].map(text),
    ),
  };
}

function openDialog(): HTMLElement | null {
  return document.body.querySelector('mat-dialog-container');
}

describe('ProformaPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('shows a progress bar while the pro-forma loads', async () => {
    const { fixture, httpMock, root } = setUp();

    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();

    httpMock.expectOne(DETAIL_URL).flush(PROFORMA);
    await answerLines(httpMock);
    await settle(fixture);

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('keeps its facts and history when the lines cannot be read', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock.expectOne(DETAIL_URL).flush(PROFORMA);
    await answerLines(httpMock, 500);
    await settle(fixture);

    expect(text(region(root, 'اقلام')?.querySelector('[role="alert"]'))).toContain(
      'اقلام پیش‌فاکتور بارگذاری نشد.',
    );
    expect(facts(root)).toHaveLength(7);
    expect(tableIn(region(root, 'سابقه تغییرات')).rows).toHaveLength(2);
  });

  it('shows «اقلام» directly after the facts, before the warnings', async () => {
    const { root } = await loaded();

    const headings = [...root.querySelectorAll('h2')].map(text);
    expect(headings.slice(0, 3)).toEqual(['مشخصات و وضعیت', 'اقلام', 'هشدارها']);
  });

  it('heads the page «پیش‌فاکتور <number>», its one level-one heading', async () => {
    const { root } = await loaded();

    const headings = root.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(text(headings[0])).toBe('پیش‌فاکتور 1405090801');
  });

  it('states its facts as one list of terms and values, in the contract’s order', async () => {
    const { root } = await loaded();

    expect(facts(root)).toEqual([
      ['تاریخ', '۱۴۰۵/۰۹/۰۸'],
      ['اعتبار تا', '۱۴۰۵/۰۹/۲۰'],
      ['مشتری', 'الکتریک پارس'],
      ['کد تفصیلی', '02/1/002'],
      ['مبلغ نهایی (ریال)', '۱۶۵٬۹۲۰٬۰۰۰'],
      ['وضعیت', 'تأییدشده'],
      ['تاریخ تأیید', '۱۴۰۵/۰۹/۱۲'],
    ]);
  });

  it('says what Nosa lacks, and that no approval is recorded yet', async () => {
    const { root } = await loaded(AWAITING);

    expect(facts(root)).toEqual([
      ['تاریخ', '۱۴۰۵/۰۹/۰۸'],
      ['اعتبار تا', 'ثبت نشده'],
      ['مشتری', 'نامشخص'],
      ['کد تفصیلی', '—'],
      ['مبلغ نهایی (ریال)', '۱۶۵٬۹۲۰٬۰۰۰'],
      ['وضعیت', 'در انتظار تأیید'],
      ['تاریخ تأیید', '-'],
    ]);
  });

  it('lists each flag in the «هشدارها» region, its label first and then its fix in Nosa', async () => {
    const { root } = await loaded(AWAITING);

    const heading = [...root.querySelectorAll('h2')].find((h2) => text(h2) === 'هشدارها');
    const region = heading?.closest('section');
    expect(region?.getAttribute('aria-labelledby')).toBe(heading?.id);
    const items = [...(region?.querySelectorAll('li') ?? [])].map(text);
    expect(items).toHaveLength(2);
    expect(items[0].startsWith('اطلاعات ناقص: تاریخ اعتبار ثبت نشده')).toBe(true);
    expect(items[0]).toContain('پیش‌فاکتور جدید با تاریخ اعتبار در نوسا صادر شود');
    expect(items[1].startsWith('مشتری بدون کد تفصیلی')).toBe(true);
  });

  it('has no «هشدارها» region when nothing needs follow-up', async () => {
    const { root } = await loaded({ ...PROFORMA, flags: [] });

    expect([...root.querySelectorAll('h2')].map(text)).not.toContain('هشدارها');
  });

  it('offers one button per move its status allows, in the API’s order', async () => {
    expect(moveButtons((await loaded()).root)).toEqual([
      'برگشت به در انتظار تأیید',
      'ابطال',
      'مختومه کردن',
    ]);
  });

  it('shows the history newest first, on Tehran’s clock, «-» where a move has nothing', async () => {
    const { root } = await loaded();

    expect(history(root)).toEqual({
      headers: ['کاربر', 'تاریخ و زمان', 'تغییر', 'دلیل', 'تاریخ تأیید'],
      rows: [
        [
          'کریمی',
          '۱۴۰۵/۰۹/۱۵ ۱۱:۳۰',
          'برگشت به در انتظار تأیید',
          'تاریخ تأیید اشتباه ثبت شده بود',
          '-',
        ],
        ['فرهادی', '۱۴۰۵/۰۹/۱۲ ۱۰:۰۰', 'تأیید', '-', '۱۴۰۵/۰۹/۱۱'],
      ],
    });
  });

  it('says no move is recorded yet, with no history table, for an untouched pro-forma', async () => {
    const { root } = await loaded(AWAITING);

    expect(root.querySelector('table[aria-label="سابقه"]')).toBeNull();
    expect(text(root)).toContain('هنوز تغییری ثبت نشده است.');
  });

  it('is the not-found page for a pro-forma not in the sales data', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock
      .expectOne(DETAIL_URL)
      .flush(problem('proforma-not-found', 404), { status: 404, statusText: 'Not Found' });
    await settle(fixture);

    expect(root.querySelector('app-not-found-page')).not.toBeNull();
    expect(root.querySelectorAll('h1')).toHaveLength(1);
  });

  it('says Nosa cannot be read when the API answers 503 sales-data-unavailable, and reads again', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock
      .expectOne(DETAIL_URL)
      .flush(problem('sales-data-unavailable', 503), { status: 503, statusText: 'Unavailable' });
    await settle(fixture);

    const alert = root.querySelector<HTMLElement>('[role="alert"]');
    expect(text(alert)).toContain('اطلاعات نوسا در دسترس نیست.');

    buttonNamed(alert ?? root, 'تلاش دوباره')?.click();
    TestBed.inject(ApplicationRef).tick();
    httpMock.expectOne(DETAIL_URL).flush(PROFORMA);
    await answerLines(httpMock);
    await settle(fixture);

    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('says the pro-forma could not be loaded for any other failure', async () => {
    const { fixture, httpMock, root } = setUp();
    httpMock.expectOne(DETAIL_URL).flush(null, { status: 500, statusText: 'Error' });
    await settle(fixture);

    expect(text(root.querySelector('[role="alert"]'))).toContain('پیش‌فاکتور بارگذاری نشد.');
  });

  describe('a move', () => {
    it('voids it with the reason and the status the page showed, then reads it again', async () => {
      const { fixture, httpMock, root } = await loaded();

      buttonNamed(root, 'ابطال')?.click();
      await fixture.whenStable();
      const dialog = openDialog();
      expect(text(dialog?.querySelector('h2'))).toBe('ابطال پیش‌فاکتور');

      const reason = dialog?.querySelector('textarea');
      reason!.value = 'مشتری منصرف شد';
      reason!.dispatchEvent(new Event('input'));
      buttonNamed(dialog!, 'ثبت')?.click();
      await fixture.whenStable();

      const request = httpMock.expectOne({ method: 'POST', url: `${DETAIL_URL}/voiding` });
      expect(request.request.body).toEqual({
        expectedStatus: 'approved',
        reason: 'مشتری منصرف شد',
        expectedToCredit: 0,
        expectedReleased: 0,
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, {
        ...PROFORMA,
        status: 'void',
        allowedMoves: ['reopen'],
      });

      expect(openDialog()).toBeNull();
      expect(moveButtons(root)).toEqual(['بازگشایی']);
    });

    it('approves it on today’s date by default', async () => {
      const { fixture, httpMock, root } = await loaded({ ...AWAITING, date: '2026-01-01' });

      buttonNamed(root, 'تأیید')?.click();
      await fixture.whenStable();
      const dialog = openDialog();
      expect(text(dialog?.querySelector('h2'))).toBe('تأیید پیش‌فاکتور');

      buttonNamed(dialog!, 'ثبت')?.click();
      await fixture.whenStable();

      const request = httpMock.expectOne({ method: 'POST', url: `${DETAIL_URL}/approval` });
      expect(request.request.body).toEqual({
        expectedStatus: 'awaiting',
        approvalDate: toIsoCalendarDate(tehranToday()),
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, PROFORMA);

      expect(openDialog()).toBeNull();
    });

    it('says someone else moved it, in the open dialog, and reads the page again', async () => {
      const { fixture, httpMock, root } = await loaded();

      buttonNamed(root, 'ابطال')?.click();
      await fixture.whenStable();
      const dialog = openDialog()!;
      const reason = dialog.querySelector('textarea')!;
      reason.value = 'مشتری منصرف شد';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(dialog, 'ثبت')?.click();
      await fixture.whenStable();

      httpMock
        .expectOne(`${DETAIL_URL}/voiding`)
        .flush(problem('proforma-status-changed', 409), { status: 409, statusText: 'Conflict' });
      await rereadAnswered(httpMock, fixture, {
        ...PROFORMA,
        status: 'awaiting',
        approvalDate: null,
        allowedMoves: ['approve', 'void'],
      });

      expect(text(openDialog()?.querySelector('[role="alert"]'))).toContain(
        'توسط کاربر دیگری تغییر کرده است',
      );
      expect(facts(root).find(([term]) => term === 'وضعیت')?.[1]).toBe('در انتظار تأیید');
    });
  });

  describe('settlement terms, deliveries and obligations', () => {
    it('places «برنامه تحویل» before «شرایط تسویه», both after the warnings and before «تعهدات»', async () => {
      const { root } = await loaded(SETTLED);

      expect([...root.querySelectorAll('h2')].map(text)).toEqual([
        'مشخصات و وضعیت',
        'اقلام',
        'هشدارها',
        'برنامه تحویل',
        'شرایط تسویه',
        'تعهدات',
        'فاکتورها',
        'سابقه تغییرات',
      ]);
    });

    it('puts «برنامه تحویل» right after «اقلام» when nothing needs follow-up', async () => {
      const { root } = await loaded({ ...SETTLED, flags: [] });

      expect([...root.querySelectorAll('h2')].map(text).slice(0, 3)).toEqual([
        'مشخصات و وضعیت',
        'اقلام',
        'برنامه تحویل',
      ]);
    });

    it('reaches «ویرایش برنامه تحویل» before «ویرایش شرایط تسویه» in document order', async () => {
      const { root } = await loaded(SETTLED);
      const deliveries = buttonNamed(root, 'ویرایش برنامه تحویل');
      const terms = buttonNamed(root, 'ویرایش شرایط تسویه');

      expect(deliveries).toBeDefined();
      expect(terms).toBeDefined();
      expect(
        deliveries!.compareDocumentPosition(terms!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('states Nosa’s payment text, the terms’ state and their sum as one list', async () => {
      const { root } = await loaded(SETTLED);

      expect(region(root, 'شرایط تسویه')).not.toBeNull();
      expect(facts(root, '.settlement-terms')).toEqual([
        ['روش پرداخت در نوسا', '۳۰ درصد پیش پرداخت، الباقی چک'],
        ['توضیحات در نوسا', 'ثبت نشده'],
        ['وضعیت شرایط تسویه', 'ناقص'],
        ['جمع شرایط تسویه (ریال)', '۹۹٬۷۷۶٬۰۰۰ از ۱۶۵٬۹۲۰٬۰۰۰'],
      ]);
    });

    it('lists the terms: kind and amount, methods in order, due basis and due date', async () => {
      const { root } = await loaded(SETTLED);

      const table = region(root, 'شرایط تسویه')?.querySelector('table');
      expect(table?.getAttribute('aria-label')).toBe('شرایط تسویه');
      expect(tableIn(region(root, 'شرایط تسویه'))).toEqual({
        headers: ['عنوان', 'مبلغ', 'روش پرداخت', 'سررسید', 'تاریخ سررسید'],
        rows: [
          ['پیش‌پرداخت', '۳۰ درصد: ۴۹٬۷۷۶٬۰۰۰', 'نقد/واریز', '۳ روز پس از تأیید', '۱۴۰۵/۰۹/۱۵'],
          ['قسط 1', '۵۰٬۰۰۰٬۰۰۰', 'چک، اعتبار حساب مشتری', '۳۰ روز پس از فاکتور تحویل 2', 'نامشخص'],
        ],
      });
    });

    it('says no terms are recorded, with no table and no sum, for a pro-forma without them', async () => {
      const { root } = await loaded(AWAITING);

      const terms = region(root, 'شرایط تسویه');
      expect(terms?.querySelector('table')).toBeNull();
      expect(text(terms)).toContain('شرایط تسویه ثبت نشده است.');
      expect(facts(root, '.settlement-terms')).toEqual([
        ['روش پرداخت در نوسا', 'ثبت نشده'],
        ['توضیحات در نوسا', 'ثبت نشده'],
        ['وضعیت شرایط تسویه', 'ثبت نشده'],
      ]);
    });

    it('lists the deliveries, an undated one «نامشخص» and a missing note «-»', async () => {
      const { root } = await loaded(SETTLED);

      expect(tableIn(region(root, 'برنامه تحویل'))).toEqual({
        headers: ['تحویل', 'تاریخ', 'توضیح'],
        rows: [
          ['1', '۱۴۰۵/۱۰/۰۵', 'مرحله اول'],
          ['2', 'نامشخص', '-'],
        ],
      });
    });

    it('says no delivery is scheduled, with no table, when there is none', async () => {
      const { root } = await loaded(AWAITING);

      const deliveries = region(root, 'برنامه تحویل');
      expect(deliveries?.querySelector('table')).toBeNull();
      expect(text(deliveries)).toContain('برنامه تحویل ثبت نشده است.');
    });

    it('lists the active obligations first, then the ones out of the reckoning with why', async () => {
      const { root } = await loaded(SETTLED);

      expect(tableIn(region(root, 'تعهدات'))).toEqual({
        headers: [
          'نوع',
          'عنوان',
          'مبلغ',
          'سررسید',
          'روش پرداخت',
          'فاکتور',
          'تسویه‌شده',
          'باقی‌مانده',
          'وضعیت',
        ],
        rows: [
          ['قطعی', 'پیش‌پرداخت', '۴۹٬۷۷۶٬۰۰۰', '۱۴۰۵/۰۹/۱۵', 'نقد/واریز', '-', '-', '-', 'فعال'],
          [
            'پیش‌بینی',
            'پیش‌پرداخت',
            '۴۰٬۰۰۰٬۰۰۰',
            '۱۴۰۵/۰۹/۱۰',
            'نقد/واریز',
            '-',
            '-',
            '-',
            'خارج از محاسبه — شرایط تسویه تغییر کرد',
          ],
        ],
      });
    });

    it('says no obligation is recorded when there is none', async () => {
      const { root } = await loaded(AWAITING);

      expect(region(root, 'تعهدات')?.querySelector('table')).toBeNull();
      expect(text(region(root, 'تعهدات'))).toContain('تعهدی ثبت نشده است.');
    });

    it('offers both edits while awaiting or approved, and neither once void or closed', async () => {
      const approved = await loaded(SETTLED);
      expect(buttonNamed(approved.root, 'ویرایش شرایط تسویه')).toBeDefined();
      expect(buttonNamed(approved.root, 'ویرایش برنامه تحویل')).toBeDefined();
      TestBed.resetTestingModule();

      const voided = await loaded({ ...SETTLED, status: 'void', allowedMoves: ['reopen'] });
      expect(buttonNamed(voided.root, 'ویرایش شرایط تسویه')).toBeUndefined();
      expect(buttonNamed(voided.root, 'ویرایش برنامه تحویل')).toBeUndefined();
    });

    it('names the new flags in «هشدارها» with what to do', async () => {
      const { root } = await loaded({
        ...SETTLED,
        flags: ['incomplete-terms', 'obligations-mismatch'],
      });

      const items = [...(region(root, 'هشدارها')?.querySelectorAll('li') ?? [])].map(text);
      expect(items[0]).toBe('شرایط تسویه ناقص : شرایط تسویه را کامل کنید.');
      expect(items[1]).toBe('مغایرت مبلغ با تعهدات : شرایط تسویه را با مبلغ تازه دوباره ثبت کنید.');
    });

    it('names the bounced-cheque flags in «هشدارها» with where to decide', async () => {
      const { root } = await loaded({
        ...SETTLED,
        flags: ['bounced-cheque', 'bounced-cheque-awaiting'],
      });

      const items = [...(region(root, 'هشدارها')?.querySelectorAll('li') ?? [])].map(text);
      expect(items[0]).toMatch(/^چک برگشتی : .*«حساب مشتری»/);
      expect(items[1]).toMatch(/^چک برگشتی در انتظار وصول : .*«حساب مشتری»/);
    });

    it('names a terms or deliveries change in the history', async () => {
      const { root } = await loaded({
        ...SETTLED,
        history: [
          {
            move: 'change-deliveries',
            fromStatus: 'approved',
            toStatus: 'approved',
            by: 'کریمی',
            at: '2026-12-06T08:00:00.000Z',
            reason: 'تاریخ دوم معلوم شد',
            approvalDate: null,
          },
          {
            move: 'register-terms',
            fromStatus: 'awaiting',
            toStatus: 'awaiting',
            by: 'فرهادی',
            at: '2026-12-03T06:30:00.000Z',
            reason: null,
            approvalDate: null,
          },
        ],
      });

      expect(history(root).rows.map((row) => row[2])).toEqual([
        'تغییر برنامه تحویل',
        'ثبت شرایط تسویه',
      ]);
    });

    it('says nothing is recorded yet in the history for an untouched pro-forma', async () => {
      const { root } = await loaded(AWAITING);

      expect(text(root)).toContain('هنوز تغییری ثبت نشده است.');
    });

    it('opens «ویرایش شرایط تسویه» with the page’s version and reads the page again once saved', async () => {
      const { fixture, httpMock, root } = await loaded(SETTLED);

      buttonNamed(root, 'ویرایش شرایط تسویه')?.click();
      await fixture.whenStable();
      const dialog = openDialog()!;
      expect(text(dialog.querySelector('h2'))).toBe('ویرایش شرایط تسویه');
      const reason = dialog.querySelector('textarea')!;
      reason.value = 'به درخواست مشتری';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(dialog, 'ثبت')?.click();
      await fixture.whenStable();

      const request = httpMock.expectOne({ method: 'PUT', url: `${DETAIL_URL}/settlement-terms` });
      expect(request.request.body.expectedVersion).toBe(4);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, { ...SETTLED, version: 5 });

      expect(openDialog()).toBeNull();
    });

    it('reads the page again behind «ویرایش برنامه تحویل» when someone else changed the pro-forma', async () => {
      const { fixture, httpMock, root } = await loaded(SETTLED);

      buttonNamed(root, 'ویرایش برنامه تحویل')?.click();
      await fixture.whenStable();
      const dialog = openDialog()!;
      expect(text(dialog.querySelector('h2'))).toBe('ویرایش برنامه تحویل');
      const reason = dialog.querySelector('textarea')!;
      reason.value = 'تاریخ دوم معلوم شد';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(dialog, 'ثبت')?.click();
      await fixture.whenStable();

      httpMock
        .expectOne({ method: 'PUT', url: `${DETAIL_URL}/deliveries` })
        .flush(problem('proforma-changed', 409), { status: 409, statusText: 'Conflict' });
      await rereadAnswered(httpMock, fixture, { ...SETTLED, version: 6 });

      expect(text(openDialog()?.querySelector('[role="alert"]'))).toContain(
        'توسط کاربر دیگری تغییر کرده است',
      );
    });
  });

  // Finance area 4 (design §5.4): what settles each firm obligation, and from which account.
  describe('settlements of its firm obligations', () => {
    const SETTLED_FIRMLY = {
      ...SETTLED,
      flags: ['customer-mismatch'],
      obligations: [
        {
          id: 'o-1',
          termTitle: 'پیش‌پرداخت',
          kind: 'firm',
          amount: 49776000,
          dueDate: '2026-12-06',
          methods: ['cash'],
          state: 'active',
          outReason: null,
          outAt: null,
          invoice: null,
          outInvoice: null,
          settled: 23000000,
          stillOwed: 26776000,
          settlements: [
            {
              id: 'a-1',
              kind: 'allocation',
              amount: 13000000,
              accountDetailCode: '02/1/002',
              receipt: {
                reference: 'rcp-520-1',
                label: 'دریافت سند 520',
                description: 'واریز به ملی 6007',
                inNosa: true,
              },
            },
            {
              id: 's-1',
              kind: 'credit-spend',
              amount: 10000000,
              accountDetailCode: '02/1/002',
              receipt: null,
            },
          ],
        },
        {
          id: 'o-2',
          termTitle: 'قسط 1',
          kind: 'forecast',
          amount: 116144000,
          dueDate: '2027-01-25',
          methods: ['cheque'],
          state: 'active',
          outReason: null,
          outAt: null,
          invoice: null,
          outInvoice: null,
          settled: null,
          stillOwed: null,
          settlements: [],
        },
      ],
    };

    it('shows what is settled and still owed of a firm obligation, «-» for a forecast', async () => {
      const { root } = await loaded(SETTLED_FIRMLY);

      const rows = tableIn(region(root, 'تعهدات')).rows;
      expect(rows.map((row) => row.slice(6, 8))).toEqual([
        ['۲۳٬۰۰۰٬۰۰۰', '۲۶٬۷۷۶٬۰۰۰'],
        ['-', '-'],
      ]);
    });

    it('lists, per firm obligation settled, where each settlement came from', async () => {
      const { root } = await loaded(SETTLED_FIRMLY);

      const table = root.querySelector('table[aria-label="تسویه‌های پیش‌پرداخت"]');
      expect([...(table?.querySelectorAll('thead th') ?? [])].map(text)).toEqual(['از', 'مبلغ']);
      expect(
        [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
          [...row.querySelectorAll('td')].map(text),
        ),
      ).toEqual([
        ['دریافت سند 520 (واریز به ملی 6007)', '۱۳٬۰۰۰٬۰۰۰'],
        ['اعتبار حساب مشتری', '۱۰٬۰۰۰٬۰۰۰'],
      ]);
      expect(root.querySelector('table[aria-label="تسویه‌های قسط 1"]')).toBeNull();
    });

    it('names each invoice’s instalment apart, in the table and over its settlements', async () => {
      const [firm] = SETTLED_FIRMLY.obligations;
      const instalmentOf = (number: string) => ({
        ...firm,
        id: `o-${number}`,
        termTitle: 'قسط 1',
        invoice: { reference: `inv-${number}`, number },
      });
      const { root } = await loaded({
        ...SETTLED_FIRMLY,
        obligations: [instalmentOf('10347'), instalmentOf('10412')],
      });

      const obligations = region(root, 'تعهدات');
      expect(tableIn(obligations).rows.map((row) => row[1])).toEqual([
        'قسط 1 فاکتور 10347',
        'قسط 1 فاکتور 10412',
      ]);
      const names = ['تسویه‌های قسط 1 فاکتور 10347', 'تسویه‌های قسط 1 فاکتور 10412'];
      expect([...(obligations?.querySelectorAll('h3') ?? [])].map(text)).toEqual(names);
      expect(
        [...(obligations?.querySelectorAll('.obligation-settlements table') ?? [])].map((table) =>
          table.getAttribute('aria-label'),
        ),
      ).toEqual(names);
    });

    it('links to the customer’s account, and names a customer mismatch in «هشدارها»', async () => {
      const { root } = await loaded(SETTLED_FIRMLY);

      const link = [...root.querySelectorAll('a')].find((anchor) => text(anchor) === 'حساب مشتری');
      expect(link?.getAttribute('href')).toBe('/finance/customer-accounts/02%2F1%2F002');
      expect(text(region(root, 'هشدارها'))).toContain('مغایرت مشتری');
    });
  });

  describe('invoices and their conversion', () => {
    const CONVERTIBLE = {
      reference: 'inv-10347',
      number: '10347',
      date: '2026-12-23',
      amountForProforma: 20000000,
      totalAmount: 24000000,
      linked: true,
      status: 'not-converted',
      canConvert: true,
      canUndo: false,
    };
    const CONVERTED = {
      reference: 'inv-10412',
      number: '10412',
      date: '2026-12-28',
      amountForProforma: 10000000,
      totalAmount: 10000000,
      linked: true,
      status: 'converted',
      canConvert: false,
      canUndo: true,
    };
    const UNLINKED = {
      reference: 'inv-10301',
      number: null,
      date: null,
      amountForProforma: null,
      totalAmount: null,
      linked: false,
      status: 'converted',
      canConvert: false,
      canUndo: true,
    };
    const WITH_INVOICES = {
      ...SETTLED,
      version: 7,
      invoices: [CONVERTIBLE, CONVERTED, UNLINKED],
    };

    function buttonLabelled(scope: ParentNode | null, name: string) {
      return [...(scope?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
        (button) => (button.getAttribute('aria-label') ?? text(button)) === name,
      );
    }

    it('lists the invoices Nosa issued from it, one Nosa no longer has by its reference', async () => {
      const { root } = await loaded(WITH_INVOICES);
      const invoices = region(root, 'فاکتورها');

      expect(invoices?.querySelector('table')?.getAttribute('aria-label')).toBe('فاکتورها');
      expect(tableIn(invoices)).toEqual({
        headers: [
          'شماره',
          'تاریخ',
          'مبلغ برای این پیش‌فاکتور',
          'مبلغ کل فاکتور',
          'وضعیت',
          'اقدامات',
        ],
        rows: [
          ['10347', '۱۴۰۵/۱۰/۰۲', '۲۰٬۰۰۰٬۰۰۰', '۲۴٬۰۰۰٬۰۰۰', 'تبدیل‌نشده', 'تبدیل'],
          ['10412', '۱۴۰۵/۱۰/۰۷', '۱۰٬۰۰۰٬۰۰۰', '۱۰٬۰۰۰٬۰۰۰', 'تبدیل‌شده', 'برگشت تبدیل'],
          ['inv-10301 (در نوسا یافت نشد)', '-', '-', '-', 'تبدیل‌شده', 'برگشت تبدیل'],
        ],
      });
    });

    it('names each row’s action by its invoice, offered only as the API allows', async () => {
      const { root } = await loaded(WITH_INVOICES);
      const invoices = region(root, 'فاکتورها');

      expect(buttonLabelled(invoices, 'تبدیل فاکتور 10347 به تعهد قطعی')).toBeDefined();
      expect(buttonLabelled(invoices, 'برگشت تبدیل فاکتور 10347')).toBeUndefined();
      expect(buttonLabelled(invoices, 'برگشت تبدیل فاکتور 10412')).toBeDefined();
      expect(buttonLabelled(invoices, 'تبدیل فاکتور 10412 به تعهد قطعی')).toBeUndefined();
      expect(buttonLabelled(invoices, 'برگشت تبدیل فاکتور inv-10301')).toBeDefined();
    });

    // Finance area 7.
    it('says under the invoices what was returned of each, leading to the customer’s account', async () => {
      const { root } = await loaded({
        ...WITH_INVOICES,
        invoices: [
          CONVERTIBLE,
          { ...CONVERTED, returns: [UNDECIDED_RETURN] },
          { ...UNLINKED, returns: [{ ...LOST_RETURN, detailCode: null }] },
        ],
      });
      const invoices = region(root, 'فاکتورها');

      expect([...(invoices?.querySelectorAll('li') ?? [])].map(text)).toEqual([
        'فاکتور 10412 · مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال) · تعیین‌تکلیف‌نشده',
        'فاکتور inv-10301 · مرجوعی: ret-7700-1 (در نوسا یافت نشد) · تعیین‌شده',
      ]);
      const links = [...(invoices?.querySelectorAll('a') ?? [])];
      expect(links.map((link) => [text(link), link.getAttribute('href')])).toEqual([
        ['مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال)', '/finance/customer-accounts/02%2F1%2F002'],
      ]);
    });

    it('lists no returns when nothing was returned', async () => {
      const { root } = await loaded(WITH_INVOICES);

      expect(region(root, 'فاکتورها')?.querySelector('ul')).toBeNull();
    });

    it('says no invoice was issued from it, with no table, when there is none', async () => {
      const { root } = await loaded(SETTLED);
      const invoices = region(root, 'فاکتورها');

      expect(invoices?.querySelector('table')).toBeNull();
      expect(text(invoices)).toContain('فاکتوری از این پیش‌فاکتور در نوسا صادر نشده است.');
    });

    it('names the invoice a firm obligation came from, and the one whose conversion shrank a forecast', async () => {
      const { root } = await loaded({
        ...SETTLED,
        obligations: [
          {
            id: 'o-9',
            termTitle: 'قسط 1',
            kind: 'firm',
            amount: 7000000,
            dueDate: '2027-01-22',
            methods: ['cheque'],
            state: 'active',
            outReason: null,
            outAt: null,
            invoice: { reference: 'inv-10301', number: null },
            outInvoice: null,
          },
          {
            id: 'o-1',
            termTitle: 'قسط 1',
            kind: 'forecast',
            amount: 35000000,
            dueDate: '2027-01-25',
            methods: ['cheque'],
            state: 'out',
            outReason: 'converted',
            outAt: '2026-12-24T06:30:00.000Z',
            invoice: null,
            outInvoice: { reference: 'inv-10347', number: '10347' },
          },
        ],
      });

      const rows = tableIn(region(root, 'تعهدات')).rows;
      expect(rows.map((row) => row[1])).toEqual(['قسط 1 فاکتور inv-10301', 'قسط 1']);
      expect(rows.map((row) => row[5])).toEqual(['inv-10301 (در نوسا یافت نشد)', '-']);
      expect(rows[1][8]).toBe('خارج از محاسبه — تبدیل به قطعی، فاکتور 10347');
    });

    it('names a conversion and its undo in the history with the invoice', async () => {
      const entry = {
        fromStatus: 'approved',
        toStatus: 'approved',
        by: 'فرهادی',
        at: '2026-12-24T06:30:00.000Z',
        approvalDate: null,
      };
      const { root } = await loaded({
        ...SETTLED,
        history: [
          {
            ...entry,
            move: 'undo-conversion',
            reason: 'فاکتور اشتباه بود',
            invoice: { reference: 'inv-10301', number: null },
          },
          {
            ...entry,
            move: 'convert-invoice',
            reason: null,
            invoice: { reference: 'inv-10347', number: '10347' },
          },
        ],
      });

      expect(history(root).rows.map((row) => row[2])).toEqual([
        'برگشت تبدیل فاکتور inv-10301',
        'تبدیل فاکتور 10347',
      ]);
    });

    it('names the two invoice flags in «هشدارها» with what to do', async () => {
      const { root } = await loaded({
        ...SETTLED,
        flags: ['invoice-to-convert', 'invoice-mismatch'],
      });

      const items = [...(region(root, 'هشدارها')?.querySelectorAll('li') ?? [])].map(text);
      expect(items[0]).toContain('فاکتور تبدیل‌نشده');
      expect(items[1]).toContain('مغایرت فاکتور');
    });

    it('converts an invoice from its row and reads the page again', async () => {
      const { fixture, httpMock, root } = await loaded(WITH_INVOICES);

      buttonLabelled(region(root, 'فاکتورها'), 'تبدیل فاکتور 10347 به تعهد قطعی')?.click();
      await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        return httpMock
          .expectOne({ method: 'GET', url: `${DETAIL_URL}/invoices/inv-10347/conversion-proposal` })
          .flush(PROPOSAL);
      });
      await settle(fixture);
      const dialog = openDialog()!;
      expect(text(dialog.querySelector('h2'))).toBe('تبدیل فاکتور 10347 به تعهد قطعی');

      buttonNamed(dialog, 'تبدیل')?.click();
      await fixture.whenStable();
      const request = httpMock.expectOne({
        method: 'POST',
        url: `${DETAIL_URL}/invoices/inv-10347/conversion`,
      });
      expect(request.request.body.expectedVersion).toBe(7);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, {
        ...WITH_INVOICES,
        invoices: [{ ...CONVERTIBLE, status: 'converted', canConvert: false, canUndo: true }],
      });

      expect(openDialog()).toBeNull();
      expect(buttonLabelled(region(root, 'فاکتورها'), 'برگشت تبدیل فاکتور 10347')).toBeDefined();
    });

    it('undoes a conversion from its row with the page’s version and reads the page again', async () => {
      const { fixture, httpMock, root } = await loaded(WITH_INVOICES);

      buttonLabelled(region(root, 'فاکتورها'), 'برگشت تبدیل فاکتور 10412')?.click();
      await fixture.whenStable();
      const dialog = openDialog()!;
      expect(text(dialog.querySelector('h2'))).toBe('برگشت تبدیل فاکتور 10412');
      const reason = dialog.querySelector('textarea')!;
      reason.value = 'فاکتور اشتباه صادر شده بود';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(dialog, 'ثبت')?.click();
      await fixture.whenStable();

      const request = httpMock.expectOne({
        method: 'POST',
        url: `${DETAIL_URL}/invoices/inv-10412/conversion-undo`,
      });
      expect(request.request.body).toEqual({
        expectedVersion: 7,
        reason: 'فاکتور اشتباه صادر شده بود',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, {
        ...WITH_INVOICES,
        invoices: [CONVERTIBLE, { ...CONVERTED, status: 'not-converted', canUndo: false }],
      });

      expect(openDialog()).toBeNull();
    });
  });

  describe('changes of agreement (finance area 7b)', () => {
    const ending = { blockedBy: null, released: 0, toCredit: 0, rows: [] };
    const REPLACED_BY = {
      kind: 'replacement',
      reference: '20-1405100501',
      number: '1405100501',
      status: 'awaiting',
      holder: '20-1405100501',
      holderVersion: 3,
      reason: 'تغییر سایز کابل',
      by: 'فرهادی',
      at: '2026-12-31T05:30:00.000Z',
    };

    it('says why a void and a close are blocked where their buttons would be', async () => {
      const blocked = { ...ending, blockedBy: 'unconverted-invoice' };
      const { root } = await loaded({
        ...PROFORMA,
        allowedMoves: ['step-back'],
        endings: { void: blocked, close: blocked },
      });

      expect(moveButtons(root)).toEqual(['برگشت به در انتظار تأیید']);
      expect([...root.querySelectorAll('.facts-panel li')].map(text)).toEqual([
        'ابطال و مختومه کردن: ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
      ]);
    });

    it('has no «پیوندها» region with no link and none to make, else puts it before the schedule', async () => {
      const without = await loaded();
      expect(region(without.root, 'پیوندها')).toBeNull();
      without.fixture.destroy();
      TestBed.resetTestingModule();

      const { root } = await loaded({ ...PROFORMA, canLink: true });
      const headings = [...root.querySelectorAll('h2')].map(text);
      expect(headings.indexOf('پیوندها')).toBe(headings.indexOf('برنامه تحویل') - 1);
      expect(headings.indexOf('پیوندها')).toBe(headings.indexOf('هشدارها') + 1);
    });

    it('opens the link dialog, and reads the page again once the link is recorded', async () => {
      const { fixture, httpMock, root } = await loaded({ ...PROFORMA, version: 2, canLink: true });

      buttonNamed(region(root, 'پیوندها')!, 'ثبت الحاقیه')?.click();
      const candidates = await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        return httpMock.expectOne(`${DETAIL_URL}/link-candidates`);
      });
      candidates.flush({ items: [] });
      await settle(fixture);

      expect(text(openDialog()?.querySelector('h2'))).toBe('ثبت الحاقیه');
      buttonNamed(openDialog()!, 'انصراف')?.click();
      await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        expect(openDialog()).toBeNull();
      });
    });

    it('opens no move or link dialog on old amounts while it reads again, and keeps the focus', async () => {
      const body = {
        ...PROFORMA,
        status: 'approved',
        allowedMoves: ['void'],
        canLink: true,
        linkedFrom: [REPLACED_BY],
      };
      const { fixture, httpMock, root } = await loaded(body);
      const buttons = () =>
        ['ابطال', 'ثبت جایگزینی', 'ثبت الحاقیه', 'حذف پیوند 1405100501'].map((name) =>
          buttonNamed(root, name)!,
        );
      const disabled = () => buttons().map((button) => button.getAttribute('aria-disabled'));
      const before = disabled();
      expect(before).not.toContain('true');

      buttonNamed(root, 'ابطال')?.click();
      await fixture.whenStable();
      const reason = openDialog()!.querySelector('textarea')!;
      reason.value = 'مشتری منصرف شد';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(openDialog()!, 'ثبت')?.click();
      await fixture.whenStable();
      httpMock
        .expectOne(`${DETAIL_URL}/voiding`)
        .flush(
          { type: 'https://my-api-doc.dev/problems/proforma-ending-changed', status: 409 },
          { status: 409, statusText: 'Conflict' },
        );
      const reread = await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        return httpMock.expectOne({ method: 'GET', url: DETAIL_URL });
      });
      buttonNamed(openDialog()!, 'انصراف')?.click();
      await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        expect(openDialog()).toBeNull();
      });

      expect(disabled()).toEqual(['true', 'true', 'true', 'true']);
      for (const button of buttons()) {
        button.focus();
        expect(document.activeElement).toBe(button);
        button.click();
        TestBed.inject(ApplicationRef).tick();
        expect(openDialog()).toBeNull();
      }

      reread.flush(body);
      await settle(fixture);
      expect(disabled()).toEqual(before);
    });

    it('removes a link from the old one’s page through the new one’s record', async () => {
      const { fixture, httpMock, root } = await loaded({
        ...PROFORMA,
        status: 'void',
        allowedMoves: [],
        linkedFrom: [REPLACED_BY],
      });

      buttonNamed(region(root, 'پیوندها')!, 'حذف پیوند 1405100501')?.click();
      await fixture.whenStable();
      const reason = openDialog()!.querySelector('textarea')!;
      reason.value = 'جایگزینی اشتباه بود';
      reason.dispatchEvent(new Event('input'));
      buttonNamed(openDialog()!, 'ثبت')?.click();
      await fixture.whenStable();

      const request = httpMock.expectOne('/api/finance/proformas/20-1405100501/link-removal');
      expect(request.request.body).toEqual({ expectedVersion: 3, reason: 'جایگزینی اشتباه بود' });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await rereadAnswered(httpMock, fixture, { ...PROFORMA, linkedFrom: [] });

      expect(region(root, 'پیوندها')).toBeNull();
    });

    it('says in «تعهدات» what a close released of a prepayment, and nothing of the others', async () => {
      const [, firm] = SETTLED.obligations;
      const { root } = await loaded({
        ...SETTLED,
        obligations: [
          { ...firm, id: 'o1', settled: 6000000, released: 24000000, stillOwed: 0 },
          { ...firm, id: 'o2', termTitle: 'قسط 1', settled: 0, released: 0, stillOwed: 5 },
        ],
      });

      expect([...region(root, 'تعهدات')!.querySelectorAll('li')].map(text)).toEqual([
        'پیش‌پرداخت — آزادشده با مختومه شدن: ۲۴٬۰۰۰٬۰۰۰',
      ]);
    });
  });
});
