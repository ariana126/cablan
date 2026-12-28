import { HttpTestingController } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { endAlignedColumns } from '../../ui/testing/end-aligned-columns';
import { ReceiptTriagePage } from './receipt-triage-page';
import { buttonsNamed, openFiltered, tableOf, text } from './testing/filtered-page';
import { EVERY_STATE, HISTORY, PENDING } from './testing/receipt-triage';

const API = '/api/finance/receipt-triage';
const PROBLEMS = 'https://my-api-doc.dev/problems';
const REASON = 'اشتباه به فروش داده شد';

async function open(query = '') {
  const page = await openFiltered(`finance/receipt-triage${query}`, ReceiptTriagePage, API);
  const { httpMock, root, settled } = page;
  const tick = () => TestBed.inject(ApplicationRef).tick();

  const readWith = (params: Record<string, string>) => {
    tick();
    const request = httpMock.expectOne(({ method, url }) => method === 'GET' && url === API);
    const sent = request.request.params;
    expect(Object.fromEntries(sent.keys().map((key) => [key, sent.get(key)]))).toEqual(params);
    return request;
  };
  const dialog = () => document.querySelector<HTMLElement>('mat-dialog-container');

  return {
    ...page,
    tick,
    readWith,
    dialog,
    /** Answers the read the page is waiting for, which asked for exactly `params`. */
    async answer(body: object = PENDING, params: Record<string, string> = { state: 'pending' }) {
      readWith(params).flush(body);
      await settled();
    },
    async fail(status: number, type: string) {
      readWith({ state: 'pending' }).flush(
        { type: `${PROBLEMS}/${type}`, status },
        { status, statusText: type },
      );
      await settled();
    },
    /** A click that leads to a request, which `whenStable()` would wait for. */
    press(name: string, within: ParentNode = root) {
      const [button] = buttonsNamed(within, name);
      expect(button, name).toBeDefined();
      button.click();
      tick();
    },
    /** Opens a row's dialog. */
    async openDialog(name: string) {
      const [button] = buttonsNamed(root, name);
      expect(button, name).toBeDefined();
      button.focus();
      button.click();
      await settled();
      return dialog()!;
    },
    /** Types a reason in the open dialog and sends it. */
    async send(reason: string) {
      const field = dialog()!.querySelector('textarea')!;
      field.value = reason;
      field.dispatchEvent(new Event('input'));
      await settled();
      buttonsNamed(dialog()!, 'ثبت')[0].click();
      await Promise.resolve();
      tick();
    },
    written: (path: string) => httpMock.expectOne({ method: 'POST', url: `${API}/${path}` }),
    alerts: () => [...document.querySelectorAll('[role="alert"]')].map(text),
    heading: () => root.querySelector('h1'),
  };
}

const DONE = [null, { status: 204, statusText: 'No Content' }] as const;
const refusal = (type: string, status: number) =>
  [
    { type: `${PROBLEMS}/${type}`, status },
    { status, statusText: type },
  ] as const;

const rows = (root: HTMLElement) => tableOf(root, 'دریافت‌ها');
/** What a row offers, by the words shown. */
const actions = (root: HTMLElement) =>
  [...(rows(root).element?.querySelectorAll('tbody tr') ?? [])].map((row) =>
    [...row.querySelectorAll('button')].map(text),
  );

describe('ReceiptTriagePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('opens on the pending receipts, with their total', async () => {
    const { root, answer, query } = await open();
    expect(text(root.querySelector('h1'))).toBe('دریافت پرداخت');
    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();
    await answer();

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
    expect(rows(root).headers).toEqual([
      'تاریخ',
      'سند',
      'مشتری',
      'نوع',
      'شرح',
      'شماره چک',
      'سررسید چک',
      'مبلغ',
      'وضعیت',
      'اقدامات',
    ]);
    expect(rows(root).rows.map((row) => row.slice(0, 9))).toEqual([
      [
        '۱۴۰۵/۰۹/۲۶',
        '530',
        'الکتریک پارس',
        'چک',
        '-',
        '594227',
        '۱۴۰۵/۱۱/۰۲',
        '۸٬۰۰۰٬۰۰۰',
        'منتظر تصمیم',
      ],
      [
        '۱۴۰۵/۰۹/۲۶',
        '530',
        'الکتریک پارس',
        'چک',
        '-',
        '594228',
        '۱۴۰۵/۱۲/۰۲',
        '۷٬۰۰۰٬۰۰۰',
        'منتظر تصمیم',
      ],
      [
        '۱۴۰۵/۰۹/۲۴',
        '520',
        'الکتریک پارس',
        'نقد/واریز',
        'واریز به ملی 6007',
        '-',
        '-',
        '۲۰٬۰۰۰٬۰۰۰',
        'منتظر تصمیم',
      ],
    ]);
    expect(text(root.querySelector('dl dt'))).toBe('منتظر تصمیم');
    expect(text(root.querySelector('dl dd'))).toBe('۳ ردیف، ۳۵٬۰۰۰٬۰۰۰ ریال');
    const { headers, cells } = endAlignedColumns(rows(root).element!);
    expect(cells).toEqual(headers);
    expect(headers.indexOf(true)).toBe(7);
    expect(query()).toEqual({});
  });

  it('offers on each receipt what its state allows', async () => {
    const { root, answer } = await open('?state=all');
    await answer(EVERY_STATE, { state: 'all' });

    expect(actions(root)).toEqual([
      ['تخصیص به فروش', 'کنار گذاشتن'],
      ['تخصیص به فروش', 'سابقه'],
      ['کنار گذاشتن', 'سابقه'],
    ]);
    for (const name of [
      'تخصیص به فروش: چک 594227',
      'کنار گذاشتن: چک 594227',
      'تخصیص به فروش: دریافت سند 520',
      'سابقه: دریافت سند 520',
      'کنار گذاشتن: دریافت سند 550',
    ]) {
      expect(buttonsNamed(root, name), name).toHaveLength(1);
    }
  });

  it('shows why a receipt was set aside, beside its state', async () => {
    const { root, answer } = await open('?state=all');
    await answer(EVERY_STATE, { state: 'all' });

    expect(rows(root).rows.map((row) => row[8])).toEqual([
      'منتظر تصمیم',
      'کنارگذاشته بابت خرید مس است',
      'تخصیص‌یافته به فروش',
    ]);
    expect([...root.querySelectorAll('.triage-reason')].map(text)).toEqual(['بابت خرید مس است']);
  });

  describe('the filters', () => {
    it('narrow by state and by day, and stay in the address', async () => {
      const page = await open();
      const { root, answer, press, query, tick } = page;
      await answer();

      const chosen = page.choose('وضعیت', 'همه');
      await expect.poll(() => (tick(), query())).toEqual({ state: 'all' });
      await answer(EVERY_STATE, { state: 'all' });
      await chosen;
      expect(rows(root).rows).toHaveLength(3);

      await page.click(buttonsNamed(root, 'باز کردن تقویم روز دریافت')[0]);
      const day = [
        ...document.querySelectorAll<HTMLElement>('mat-datepicker-content .mat-calendar-body-cell'),
      ].find((cell) => text(cell) === '۱')!;
      day.click();
      await expect.poll(() => (tick(), query()['date'])).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      await answer(EVERY_STATE, { state: 'all', date: query()['date'] });

      press('پاک کردن تاریخ');
      await expect.poll(() => (tick(), query())).toEqual({ state: 'all' });
      await answer(EVERY_STATE, { state: 'all' });
    });

    it('open as the address says, with no pending total where nothing can be pending', async () => {
      const { root, answer } = await open('?state=set-aside&date=2026-12-15');
      await answer(
        { rows: [EVERY_STATE.rows[1]], pendingTotal: { count: 0, amount: 0 } },
        { state: 'set-aside', date: '2026-12-15' },
      );

      expect(root.querySelector<HTMLInputElement>('app-jalali-datetime-field input')!.value).toBe(
        '1405/09/24',
      );
      expect(text(root.querySelector('mat-select'))).toBe('کنارگذاشته');
      expect(root.querySelector('dl')).toBeNull();
    });

    it('offer the pending ones, the two decisions and all', async () => {
      const { root, answer, click } = await open();
      await answer();

      await click(root.querySelector<HTMLElement>('.mat-mdc-select-trigger')!);

      expect([...document.querySelectorAll('mat-option')].map(text)).toEqual([
        'منتظر تصمیم',
        'تخصیص‌یافته به فروش',
        'کنارگذاشته',
        'همه',
      ]);
    });
  });

  it('says when no receipt waits for a decision', async () => {
    const { root, answer } = await open();
    await answer({ rows: [], pendingTotal: { count: 0, amount: 0 } });

    expect(rows(root).element).toBeNull();
    expect(text(root)).toContain('دریافتی منتظر تصمیم نیست.');
  });

  it('says when a filter admits none', async () => {
    const { root, answer } = await open('?date=2026-12-15');
    await answer(
      { rows: [], pendingTotal: { count: 0, amount: 0 } },
      { state: 'pending', date: '2026-12-15' },
    );

    expect(text(root)).toContain('دریافتی با این مشخصات یافت نشد.');
  });

  describe('allocating a pending receipt to sales', () => {
    const NAME = 'تخصیص به فروش: چک 594227';

    it('is sent at once, then the page reads again and focuses its heading', async () => {
      const { root, answer, press, written, heading, dialog } = await open();
      await answer();

      press(NAME);
      expect(dialog()).toBeNull();
      const request = written('to-sales');
      expect(request.request.body).toEqual({
        detailCode: '02/1/002',
        receipt: 'chq-530-594227',
        version: 3,
      });
      request.flush(...DONE);
      await answer({ ...PENDING, rows: PENDING.rows.slice(1) });

      expect(rows(root).rows).toHaveLength(2);
      expect(document.activeElement).toBe(heading());
    });

    // The version on screen is the customer's, and old once anything was decided for them.
    it('takes no other decision until the list has been read again', async () => {
      const { answer, press, written, root, dialog } = await open();
      await answer();

      press(NAME);
      press(NAME);
      press('کنار گذاشتن: دریافت سند 520');
      written('to-sales').flush(...DONE);
      press('تخصیص به فروش: چک 594228');
      expect(dialog()).toBeNull();
      expect(buttonsNamed(root, NAME)[0].getAttribute('aria-disabled')).toBe('true');

      await answer();
      expect(buttonsNamed(root, NAME)[0].getAttribute('aria-disabled')).not.toBe('true');
    });

    // The read a new filter starts may have been answered before the decision was written.
    it('reads again even when another filter is being read as it is answered', async () => {
      const { answer, press, written, readWith, root, tick } = await open();
      await answer(EVERY_STATE);

      press(NAME);
      root.querySelector<HTMLElement>('mat-select')!.click();
      tick();
      [...document.querySelectorAll<HTMLElement>('mat-option')]
        .find((option) => text(option) === 'همه')!
        .click();
      const overtaken = readWith({ state: 'all' });
      written('to-sales').flush(...DONE);

      const again = readWith({ state: 'all' });
      expect(overtaken.cancelled).toBe(true);
      expect(buttonsNamed(root, NAME)).toEqual([]);
      again.flush(EVERY_STATE);
      await expect.poll(() => buttonsNamed(root, NAME)).toHaveLength(1);
      expect(buttonsNamed(root, NAME)[0].getAttribute('aria-disabled')).not.toBe('true');
    });

    it.each([
      ['customer-account-changed', 409, 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.'],
      ['receipt-already-to-sales', 409, 'این دریافت پیش‌تر به فروش تخصیص یافته است.'],
      ['receipt-not-found', 404, 'این دریافت در حساب این مشتری یافت نشد.'],
    ])('refused as %s says so and shows the list as it is now', async (type, status, message) => {
      const { root, answer, press, written, alerts, heading } = await open();
      await answer();

      press(NAME);
      written('to-sales').flush(...refusal(type, status));
      await answer({ ...PENDING, rows: PENDING.rows.slice(1) });

      expect(alerts()).toEqual([message]);
      expect(rows(root).rows).toHaveLength(2);
      expect(document.activeElement).toBe(heading());
    });

    it('that failed can be sent again from the same list', async () => {
      const { answer, press, written, alerts, settled } = await open();
      await answer();

      press(NAME);
      written('to-sales').flush(...refusal('sales-data-unavailable', 503));
      await settled();
      expect(alerts()).toEqual(['اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.']);

      press(NAME);
      expect(alerts()).toEqual([]);
      written('to-sales').flush(...DONE);
      await answer();
    });
  });

  it('allocates one set aside to sales only with a reason', async () => {
    const { answer, openDialog, send, written } = await open('?state=all');
    await answer(EVERY_STATE, { state: 'all' });

    const dialog = await openDialog('تخصیص به فروش: دریافت سند 520');
    expect(text(dialog.querySelector('h2'))).toBe('تخصیص دریافت به فروش');
    expect(text(dialog.querySelector('.dialog-head__subtitle'))).toBe(
      'دریافت سند 520 — الکتریک پارس',
    );
    await send('واریز بابت فروش بود');

    const request = written('to-sales');
    expect(request.request.body).toEqual({
      detailCode: '02/1/002',
      receipt: 'rcp-520-1',
      version: 3,
      reason: 'واریز بابت فروش بود',
    });
    request.flush(...DONE);
    await expect.poll(() => document.querySelector('mat-dialog-container')).toBeNull();
    await answer(EVERY_STATE, { state: 'all' });
  });

  describe('setting a receipt aside', () => {
    const NAME = 'کنار گذاشتن: دریافت سند 520';

    it('sends the reason, then the page reads again and focuses its heading', async () => {
      const { answer, openDialog, send, written, heading } = await open();
      await answer();

      const dialog = await openDialog(NAME);
      expect(text(dialog.querySelector('h2'))).toBe('کنار گذاشتن دریافت');
      await send(REASON);
      const request = written('set-aside');
      expect(request.request.body).toEqual({
        detailCode: '02/1/002',
        receipt: 'rcp-520-1',
        version: 3,
        reason: REASON,
      });
      request.flush(...DONE);
      await expect.poll(() => document.querySelector('mat-dialog-container')).toBeNull();
      await answer();

      expect(document.activeElement).toBe(heading());
    });

    /** Every way out: «انصراف», the head's «بستن», Escape and a click outside. */
    const tryToClose = (dialog: HTMLElement) => {
      buttonsNamed(dialog, 'انصراف')[0].click();
      buttonsNamed(dialog, 'بستن')[0].click();
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
      );
      document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    };

    it('can’t be left while it is sent, so its answer is never lost', async () => {
      const { answer, openDialog, send, written, dialog, tick } = await open();
      await answer();

      await openDialog(NAME);
      await send(REASON);
      tryToClose(dialog()!);
      tick();
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(dialog()).not.toBeNull();

      written('set-aside').flush(...DONE);
      await expect.poll(dialog).toBeNull();
      await answer();
    });

    it.each(['انصراف', 'بستن', 'Escape'])('can be left again once refused (%s)', async (way) => {
      const { answer, openDialog, send, written, dialog, alerts, settled } = await open();
      await answer();

      await openDialog(NAME);
      await send(REASON);
      written('set-aside').flush(...refusal('receipt-has-settlements', 400));
      await expect.poll(alerts).toHaveLength(1);
      await settled();
      if (way === 'Escape') {
        dialog()!.dispatchEvent(
          new KeyboardEvent('keydown', { key: way, keyCode: 27, bubbles: true }),
        );
      } else {
        buttonsNamed(dialog()!, way)[0].click();
      }

      await expect.poll(dialog).toBeNull();
    });

    it('needs a reason', async () => {
      const { answer, openDialog, send, dialog, settled } = await open();
      await answer();

      await openDialog(NAME);
      await send('  ');
      await settled();

      expect(text(dialog()!.querySelector('mat-error'))).toBe('دلیل را بنویسید.');
    });

    it('refused for what sales used says so in the dialog', async () => {
      const { answer, openDialog, send, written, alerts } = await open();
      await answer();

      await openDialog(NAME);
      await send(REASON);
      written('set-aside').flush(...refusal('receipt-has-settlements', 400));

      await expect
        .poll(alerts)
        .toEqual(['از این دریافت تخصیص یا انتقال به اعتبار ثبت شده است؛ ابتدا آن را برگردانید.']);
    });

    it.each(['customer-account-changed', 'receipt-already-set-aside', 'receipt-not-found'])(
      'overtaken (%s) reads the list behind the dialog, which sends no more',
      async (type) => {
        const page = await open();
        const { answer, openDialog, send, written, dialog, alerts, heading } = page;
        await answer();

        await openDialog(NAME);
        await send(REASON);
        written('set-aside').flush(...refusal(type, 409));
        await expect.poll(alerts).toHaveLength(1);
        await answer({ ...PENDING, rows: PENDING.rows.slice(0, 2) });

        expect(buttonsNamed(dialog()!, 'ثبت')[0].disabled).toBe(true);

        // The button that opened it is gone from the list read again.
        buttonsNamed(dialog()!, 'انصراف')[0].click();
        await expect.poll(dialog).toBeNull();
        await expect.poll(() => document.activeElement).toBe(heading());
      },
    );
  });

  describe('a receipt’s history', () => {
    const openHistory = async () => {
      const page = await open('?state=all');
      await page.answer(EVERY_STATE, { state: 'all' });
      page.press('سابقه: دریافت سند 520');
      page.tick();
      const read = () => {
        page.tick();
        return page.httpMock.expectOne(({ url }) => url === `${API}/history`);
      };
      return { ...page, read };
    };

    it('lists its decisions, newest first', async () => {
      const { read, settled, dialog } = await openHistory();
      const request = read();
      expect(request.request.params.get('detailCode')).toBe('02/1/002');
      expect(request.request.params.get('receipt')).toBe('rcp-520-1');
      request.flush(HISTORY);
      await settled();

      expect(text(dialog()!.querySelector('h2'))).toBe('سابقه دریافت');
      const { headers, rows: entries } = tableOf(dialog()!, 'سابقه دریافت');
      expect(headers).toEqual(['کاربر', 'تاریخ و زمان', 'تغییر', 'دلیل']);
      expect(entries).toEqual([
        ['یاشار', '۱۴۰۵/۱۰/۱۰ ۱۱:۳۰', 'تخصیص به فروش', '-'],
        ['محمد', '۱۴۰۵/۱۰/۱۰ ۰۹:۰۰', 'کنار گذاشتن', 'بابت خرید مس است'],
      ]);
    });

    it('that did not load says so, and tries again', async () => {
      const { read, settled, dialog, alerts, press } = await openHistory();
      read().flush(null, { status: 500, statusText: 'x' });
      await settled();
      expect(alerts()[0]).toContain('سابقه این دریافت بارگذاری نشد.');

      press('تلاش دوباره', dialog()!);
      read().flush(HISTORY);
      await settled();
      expect(tableOf(dialog()!, 'سابقه دریافت').rows).toHaveLength(2);
    });
  });

  describe('a failed read', () => {
    it('says Nosa is out of reach, keeps the filters, and tries again', async () => {
      const { root, fail, press, answer, alerts } = await open();
      await fail(503, 'sales-data-unavailable');

      expect(alerts()[0]).toContain('اطلاعات نوسا در دسترس نیست.');
      expect(rows(root).element).toBeNull();
      expect(root.querySelector('mat-select')).not.toBeNull();

      press('تلاش دوباره');
      await answer();
      expect(rows(root).rows).toHaveLength(3);
    });

    it.each([
      [403, 'شما دسترسی لازم برای مشاهده این بخش را ندارید.'],
      [500, 'دریافت‌ها بارگذاری نشد.'],
    ])('says a %i in words', async (status, message) => {
      const { fail, alerts } = await open();
      await fail(status, 'x');

      expect(alerts()[0]).toContain(message);
    });
  });
});
