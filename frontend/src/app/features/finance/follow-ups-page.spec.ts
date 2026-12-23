import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { manyRecords } from '../../ui/paged-rows/testing/paged-list';
import { FollowUpsPage } from './follow-ups-page';
import {
  answered,
  buttonsNamed,
  FilteredPage,
  openFiltered,
  refused,
  tableOf,
  text,
} from './testing/filtered-page';
import { FOLLOW_UPS } from './testing/follow-ups';

const OVERDUE = 'تعهد قطعی سررسیدگذشته: ۲ مورد، ۴۲٬۰۰۰٬۰۰۰ ریال';
const MISMATCH = 'مغایرت پیش‌فاکتور: ۱ مورد، —';
const MISSING = 'پیش‌فاکتور یافت نشد: ۱ مورد، ۴٬۰۰۰٬۰۰۰ ریال';
const WITHOUT_TERMS = 'فاکتور بدون شرایط تسویه: ۱ مورد، ۱۰٬۰۰۰٬۰۰۰ ریال';
const UNALLOCATED = 'دریافت تخصیص‌نیافته: ۱ مورد، ۳۵٬۰۰۰٬۰۰۰ ریال';
const NOTHING = 'موردی برای پیگیری نیست.';

const open = (query = '') =>
  openFiltered(`finance/follow-ups${query}`, FollowUpsPage, '/api/finance/follow-ups');
const loaded = async (query = '', items: object[] = FOLLOW_UPS) =>
  answered(await open(query), { items });

const headers = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>('mat-expansion-panel-header'),
];
const titles = (root: HTMLElement) => headers(root).map(text);
const header = (root: HTMLElement, title: string) =>
  headers(root).find((candidate) => text(candidate) === title)!;
const openTitles = (root: HTMLElement) =>
  headers(root)
    .filter((candidate) => candidate.getAttribute('aria-expanded') === 'true')
    .map(text);

describe('FollowUpsPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows progress, and no filter, until its one read is in', async () => {
    const page = await open();

    expect(text(page.root.querySelector('h1'))).toBe('پیگیری‌ها');
    expect(page.root.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(page.root.querySelector('mat-select')).toBeNull();

    await answered(page, { items: FOLLOW_UPS });
    expect(page.root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('gives every kind present a group with its count and total, the first one open', async () => {
    const { root } = await loaded();

    expect(titles(root)).toEqual([OVERDUE, MISMATCH, MISSING, WITHOUT_TERMS, UNALLOCATED]);
    expect(openTitles(root)).toEqual([OVERDUE]);
    expect(text(root)).not.toContain(NOTHING);
  });

  it('lists an open group’s items under how it is closed', async () => {
    const { root } = await loaded();

    const list = tableOf(root, 'تعهد قطعی سررسیدگذشته');
    expect(list.headers).toEqual(['تاریخ', 'مشتری', 'شرح', 'مبلغ']);
    expect(list.rows).toEqual([
      ['۱۴۰۵/۰۹/۱۵', 'الکتریک پارس', 'پیش‌پرداخت · 1405090801', '۳۰٬۰۰۰٬۰۰۰'],
      ['۱۴۰۵/۱۰/۰۳', 'پناهنده', 'قسط 1 · فاکتور 10800', '۱۲٬۰۰۰٬۰۰۰'],
    ]);
    const region = list.element!.closest('[role="region"]')!;
    expect(region.getAttribute('aria-labelledby')).toBe(header(root, OVERDUE).id);
    expect(text(region)).toContain('با ثبت و تخصیص دریافت در حساب مشتری بسته می شود.');
  });

  it('keeps several groups open at once, and says what an item lacks', async () => {
    const { root, click } = await loaded();

    await click(header(root, MISMATCH));
    await click(header(root, MISSING));

    expect(openTitles(root)).toEqual([OVERDUE, MISMATCH, MISSING]);
    expect(tableOf(root, 'مغایرت پیش‌فاکتور').rows).toEqual([
      ['-', '02/9/001', 'پیش‌فاکتور 1405090802', '—'],
    ]);
    expect(tableOf(root, 'پیش‌فاکتور یافت نشد').rows[0].slice(0, 2)).toEqual(['-', '-']);

    await click(header(root, OVERDUE));
    expect(openTitles(root)).toEqual([MISMATCH, MISSING]);
  });

  it('leads each item to its pro-forma, its invoice, the customer’s account, or nowhere', async () => {
    const { root, click } = await loaded();
    for (const title of [MISSING, UNALLOCATED]) {
      await click(header(root, title));
    }
    const links = (name: string) =>
      [...tableOf(root, name).element!.querySelectorAll('tbody tr')].map((row) =>
        row.querySelector('a')?.getAttribute('href'),
      );

    expect(links('تعهد قطعی سررسیدگذشته')).toEqual([
      '/finance/proformas/20-1405090801',
      '/finance/invoices/inv-10800',
    ]);
    expect(links('پیش‌فاکتور یافت نشد')).toEqual([undefined]);
    expect(links('دریافت تخصیص‌نیافته')).toEqual(['/finance/customer-accounts/02%2F1%2F002']);
  });

  it('pages a group by ten, its title still of them all', async () => {
    const { root, click } = await loaded(
      '',
      manyRecords((number) => ({ ...FOLLOW_UPS[0], title: `قسط ${number}`, amount: 1000 })),
    );

    expect(titles(root)).toEqual(['تعهد قطعی سررسیدگذشته: ۲۵ مورد، ۲۵٬۰۰۰ ریال']);
    expect(tableOf(root, 'تعهد قطعی سررسیدگذشته').rows).toHaveLength(10);
    await click(root.querySelector<HTMLElement>('.mat-mdc-paginator-navigation-next')!);
    expect(tableOf(root, 'تعهد قطعی سررسیدگذشته').rows[0][2]).toBe('قسط 011');
  });

  describe('the filters', () => {
    it('narrow the groups without reading again, and are kept in the address', async () => {
      const { root, choose, chooseCustomer, query } = await loaded();

      await chooseCustomer('02/5', /^پناهنده/);
      expect(titles(root)).toEqual([
        'تعهد قطعی سررسیدگذشته: ۱ مورد، ۱۲٬۰۰۰٬۰۰۰ ریال',
        WITHOUT_TERMS,
      ]);
      expect(query()).toEqual({ customer: '02/5/700' });

      await choose('نوع', 'فاکتور بدون شرایط تسویه');
      expect(titles(root)).toEqual([WITHOUT_TERMS]);
      expect(openTitles(root)).toEqual([WITHOUT_TERMS]);
      expect(query()).toEqual({ customer: '02/5/700', kind: 'invoice-without-terms' });

      await choose('نوع', 'همه');
      await chooseCustomer('همه', /^همه مشتریان$/);
      expect(titles(root)).toHaveLength(5);
      expect(query()).toEqual({});
    });

    it('opens as the address says', async () => {
      const { root, query } = await loaded('?customer=02%2F5%2F700&kind=overdue-firm');

      expect(titles(root)).toEqual(['تعهد قطعی سررسیدگذشته: ۱ مورد، ۱۲٬۰۰۰٬۰۰۰ ریال']);
      expect(root.querySelector<HTMLInputElement>('app-searchable-select input')!.value).toBe(
        'پناهنده',
      );
      expect(query()).toEqual({ customer: '02/5/700', kind: 'overdue-firm' });
    });

    it('ignores what it does not know in the address', async () => {
      const { root } = await loaded('?customer=nobody&kind=no-such');

      expect(titles(root)).toHaveLength(5);
    });

    it('announces how much each choice leaves, naming no group', async () => {
      const { root, choose } = await loaded();
      const announced = () => text(root.querySelector('.visually-hidden[role="status"]'));
      const region = root.querySelector('.visually-hidden[role="status"]');
      expect(announced()).toBe('۶ مورد در ۵ گروه');

      await choose('نوع', 'تعهد قطعی سررسیدگذشته');
      expect(announced()).toBe('۲ مورد در ۱ گروه');

      await choose('نوع', 'فاکتور تبدیل‌نشده');
      expect(announced()).toBe('۰ مورد');
      // The same element throughout: a live region put in with its text already there is not read.
      expect(root.querySelector('.visually-hidden[role="status"]')).toBe(region);
    });

    it('offers to clear them when they leave nothing, and leaves the focus on a filter', async () => {
      const { root, click, query } = await loaded('?kind=invoice-to-convert');
      expect(titles(root)).toEqual([]);
      expect([...root.querySelectorAll('p')].map(text)).toContain(NOTHING);

      await click(buttonsNamed(root, 'پاک کردن فیلترها')[0]);

      expect(titles(root)).toHaveLength(5);
      expect(query()).toEqual({});
      expect(document.activeElement).toBe(root.querySelector('mat-select'));
    });
  });

  it('says so when nothing needs following up', async () => {
    const { root } = await loaded('', []);

    expect([...root.querySelectorAll('p')].map(text)).toContain(NOTHING);
    expect(buttonsNamed(root, 'پاک کردن فیلترها')).toHaveLength(0);
  });

  describe('a failed read', () => {
    const alert = ({ root }: FilteredPage) => text(root.querySelector('[role="alert"]'));

    it('says Nosa is out of reach, shows nothing else, and tries again', async () => {
      const page = await refused(await open(), 503, 'sales-data-unavailable');

      expect(alert(page)).toContain('اطلاعات نوسا در دسترس نیست.');
      expect(page.root.querySelector('mat-select, mat-accordion')).toBeNull();
      expect(text(page.root)).not.toContain(NOTHING);

      buttonsNamed(page.root, 'تلاش دوباره')[0].click();
      await new Promise((resolve) => setTimeout(resolve));
      await answered(page, { items: FOLLOW_UPS });
      expect(titles(page.root)).toHaveLength(5);
    });

    it('offers nobody refused another try', async () => {
      const page = await refused(await open(), 403, 'forbidden');

      expect(alert(page)).toBe('شما دسترسی لازم برای مشاهده این بخش را ندارید.');
      expect(buttonsNamed(page.root, 'تلاش دوباره')).toHaveLength(0);
    });

    it('says any other failure, with another try', async () => {
      const page = await refused(await open(), 500, 'internal');

      expect(alert(page)).toContain('پیگیری‌ها بارگذاری نشد.');
      expect(buttonsNamed(page.root, 'تلاش دوباره')).toHaveLength(1);
    });
  });
});
