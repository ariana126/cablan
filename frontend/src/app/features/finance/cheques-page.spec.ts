import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { manyRecords } from '../../ui/paged-rows/testing/paged-list';
import { ChequesPage } from './cheques-page';
import { CHEQUES } from './testing/cheques';
import {
  answered,
  buttonsNamed,
  FilteredPage,
  openFiltered,
  refused,
  tableOf,
  text,
} from './testing/filtered-page';

const NONE = 'چکی با این مشخصات یافت نشد.';
const CLEAR_RANGE = 'پاک کردن بازه';

const open = (query = '') =>
  openFiltered(`finance/cheques${query}`, ChequesPage, '/api/finance/cheques');
const loaded = async (query = '', body: object = CHEQUES) => answered(await open(query), body);

const list = (root: HTMLElement) => tableOf(root, 'چک‌های دریافتی');
const numbers = (root: HTMLElement) => list(root).rows.map((row) => row[1]);
const totals = (root: HTMLElement) => [...root.querySelectorAll('.cheque-totals li')].map(text);
const dates = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLInputElement>('app-jalali-datetime-field input')].map(
    ({ value }) => value,
  );

async function pickDay(page: FilteredPage, bound: string, day: string): Promise<void> {
  await page.click(buttonsNamed(page.root, `باز کردن تقویم ${bound}`)[0]);
  const calendars = document.body.querySelectorAll('mat-datepicker-content');
  const cell = [
    ...calendars[calendars.length - 1].querySelectorAll<HTMLElement>('.mat-calendar-body-cell'),
  ].find((candidate) => text(candidate) === day);
  await page.click(cell!);
}

describe('ChequesPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows progress until its one read is in', async () => {
    const page = await open();

    expect(text(page.root.querySelector('h1'))).toBe('چک‌های دریافتی');
    expect(page.root.querySelector('[role="progressbar"]')).not.toBeNull();

    await answered(page, CHEQUES);
    expect(page.root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('opens on the cheques due today or later, a zero as «۰»', async () => {
    const { root, query } = await loaded();

    expect(list(root).headers).toEqual([
      'سررسید',
      'شماره چک',
      'مشتری',
      'تاریخ دریافت',
      'مبلغ',
      'تخصیص‌نیافته',
      'وضعیت چک',
      'هشدار',
    ]);
    expect(list(root).rows).toEqual([
      ['۱۴۰۵/۱۰/۱۰', '594400', 'پناهنده', '۱۴۰۵/۰۹/۲۶', '۵٬۰۰۰٬۰۰۰', '۵٬۰۰۰٬۰۰۰', 'نزد صندوق', '-'],
      [
        '۱۴۰۵/۱۱/۰۲',
        '594227',
        'الکتریک پارس',
        '۱۴۰۵/۰۹/۲۶',
        '۸٬۰۰۰٬۰۰۰',
        '۸٬۰۰۰٬۰۰۰',
        'واگذارشده',
        '-',
      ],
      [
        '۱۴۰۵/۱۱/۱۲',
        '594229',
        'الکتریک پارس',
        '۱۴۰۵/۰۹/۲۶',
        '۹٬۰۰۰٬۰۰۰',
        '۰',
        'برگشتی ۱۴۰۵/۱۰/۰۶',
        'چک برگشتی در انتظار وصول',
      ],
      [
        '۱۴۰۵/۱۲/۰۲',
        '594228',
        'الکتریک پارس',
        '۱۴۰۵/۰۹/۲۶',
        '۷٬۰۰۰٬۰۰۰',
        '۰',
        'نزد صندوق',
        'خارج از فرآیند فروش',
      ],
    ]);
    expect(dates(root)).toEqual(['1405/10/10', '']);
    expect(query()).toEqual({});
  });

  it('leads each cheque to its customer’s account', async () => {
    const { root } = await loaded();

    expect(list(root).element!.querySelector('tbody a')!.getAttribute('href')).toBe(
      '/finance/customer-accounts/02%2F5%2F700',
    );
  });

  it('totals what is shown, each in its own element', async () => {
    const { root } = await loaded();

    expect(totals(root)).toEqual([
      '۳ چک، ۲۲٬۰۰۰٬۰۰۰ ریال',
      'نزد صندوق: ۱ چک، ۵٬۰۰۰٬۰۰۰ ریال',
      'واگذارشده: ۱ چک، ۸٬۰۰۰٬۰۰۰ ریال',
      'برگشتی: ۱ چک، ۹٬۰۰۰٬۰۰۰ ریال',
      'خارج از فرآیند فروش: ۱ چک، ۷٬۰۰۰٬۰۰۰ ریال',
    ]);
  });

  it('says what the list leaves out', async () => {
    const { root } = await loaded();

    expect(text(root)).toContain('چک‌های دریافت‌شده پیش از ۱۴۰۵/۰۸/۰۱ در این فهرست نیست.');
    expect(text(root)).toContain(
      '۱ سطر چک به مبلغ ۱۰٬۰۰۰٬۰۰۰ ریال با چک‌های سند خود نمی‌خواند و در این فهرست نیست.',
    );
    expect(root.querySelector('a[href="/finance/follow-ups?kind=cheque-mismatch"]')).not.toBeNull();
  });

  it('is silent about mismatched lines when there are none', async () => {
    const { root } = await loaded('', { ...CHEQUES, mismatchedLines: { count: 0, amount: 0 } });

    expect(text(root)).not.toContain('نمی‌خواند');
  });

  it('pages a long list by twenty, its totals still of them all', async () => {
    const { root } = await loaded('', {
      ...CHEQUES,
      items: manyRecords((number) => ({
        ...CHEQUES.items[1],
        reference: number,
        number,
        amount: 1000,
      })),
    });

    expect(numbers(root)).toHaveLength(20);
    expect(totals(root)[0]).toBe('۲۵ چک، ۲۵٬۰۰۰ ریال');
  });

  describe('the filters', () => {
    it('clears the range, bringing back the cheques already due', async () => {
      const { root, click, query } = await loaded();

      await click(buttonsNamed(root, CLEAR_RANGE)[0]);

      expect(numbers(root)).toEqual(['594300', '594400', '594227', '594229', '594228']);
      expect(dates(root)).toEqual(['', '']);
      expect(query()).toEqual({ from: '' });
    });

    it('narrows by customer, state and dates picked, and keeps them in the address', async () => {
      const page = await loaded();
      const { root, choose, chooseCustomer, query } = page;

      await pickDay(page, 'سررسید تا', '۲۰');
      expect(numbers(root)).toEqual(['594400']);
      expect(query()).toEqual({ to: '2027-01-10' });

      await page.click(buttonsNamed(root, CLEAR_RANGE)[0]);
      await choose('وضعیت چک', 'برگشتی');
      expect(numbers(root)).toEqual(['594300', '594229']);
      await chooseCustomer('پناه', /^پناهنده/);
      expect(numbers(root)).toEqual([]);
      expect(query()).toEqual({ customer: '02/5/700', from: '', state: 'bounced' });
    });

    it('opens as the address says', async () => {
      const { root } = await loaded('?from=2027-01-21&to=2027-02-19&state=passed-on');

      expect(numbers(root)).toEqual(['594227']);
      expect(dates(root)).toEqual(['1405/11/01', '1405/11/30']);
    });

    it('lists nothing for a range that ends before it starts, and says why', async () => {
      const page = await loaded();

      await pickDay(page, 'سررسید تا', '۵');

      expect(text(page.root.querySelector('mat-error'))).toBe(
        'پایان بازه نباید پیش از آغاز آن باشد.',
      );
      expect(list(page.root).element).toBeNull();
      expect(totals(page.root)).toEqual([]);
    });

    it('says how many of the chosen state are outside the range, and clears it from there', async () => {
      const { root, click } = await loaded('?customer=02%2F1%2F002&to=2027-01-05&state=bounced');

      expect([...root.querySelectorAll('p')].map(text)).toContain(NONE);
      expect(text(root)).toContain('۲ چک با این وضعیت بیرون بازه است.');

      const offered = buttonsNamed(root, CLEAR_RANGE);
      expect(offered).toHaveLength(2);
      await click(offered[1]);

      expect(numbers(root)).toEqual(['594300', '594229']);
      expect(text(root)).not.toContain('بیرون بازه');
      expect(buttonsNamed(root, CLEAR_RANGE)).toHaveLength(1);
      // The button pressed is gone with the message.
      expect(document.activeElement).toBe(root.querySelector('mat-select'));
    });

    it('says nothing of the range when none of the state is outside it', async () => {
      const { root } = await loaded('?state=cashed');

      expect([...root.querySelectorAll('p')].map(text)).toContain(NONE);
      expect(text(root)).not.toContain('بیرون بازه');
    });
  });

  describe('a failed read', () => {
    it('says Nosa is out of reach, shows nothing else, and tries again', async () => {
      const page = await refused(await open(), 503, 'sales-data-unavailable');

      expect(text(page.root.querySelector('[role="alert"]'))).toContain(
        'اطلاعات نوسا در دسترس نیست.',
      );
      expect(list(page.root).element).toBeNull();
      expect(page.root.querySelector('mat-select')).toBeNull();
      expect(text(page.root)).not.toContain(NONE);

      buttonsNamed(page.root, 'تلاش دوباره')[0].click();
      await new Promise((resolve) => setTimeout(resolve));
      await answered(page, CHEQUES);
      expect(numbers(page.root)).toHaveLength(4);
    });

    it.each([
      [403, 'شما دسترسی لازم برای مشاهده این بخش را ندارید.'],
      [500, 'چک‌های دریافتی بارگذاری نشد.'],
    ])('says a %i in words', async (status, message) => {
      const page = await refused(await open(), status, 'x');

      expect(text(page.root.querySelector('[role="alert"]'))).toContain(message);
    });
  });
});
