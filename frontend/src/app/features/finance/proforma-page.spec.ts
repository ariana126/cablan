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

const DETAIL_URL = '/api/finance/proformas/20-1405090801';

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
  await page.fixture.whenStable();
  return page;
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

function facts(root: HTMLElement): [string, string][] {
  const terms = [...root.querySelectorAll('dl dt')].map(text);
  const values = [...root.querySelectorAll('dl dd')].map(text);
  return terms.map((term, index) => [term, values[index]]);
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
    await settle(fixture);

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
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
    expect(text(root)).toContain('هنوز تغییر وضعیتی ثبت نشده است.');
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
});
