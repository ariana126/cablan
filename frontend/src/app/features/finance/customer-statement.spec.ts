import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import {
  AppCustomerStatement,
  AppStatementRow,
} from '../../core/finance/customer-accounts-gateway';
import { CustomerStatement } from './customer-statement';

const NOT_SUBTRACTED = 'اعتبار و دریافت تخصیص‌نیافته از این مبالغ کم نشده است.';

const PREPAYMENT: AppStatementRow = {
  proformaReference: '20-1405090801',
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  obligationId: 'o-1',
  title: 'پیش‌پرداخت',
  opening: false,
  openingDueDate: null,
  amount: 30000000,
  dueDate: '2026-12-06',
  methods: ['cash', 'cheque'],
  settled: 13000000,
  released: 0,
  stillOwed: 17000000,
  kind: 'firm',
  state: 'overdue',
  counted: true,
};
const INSTALMENT: AppStatementRow = {
  ...PREPAYMENT,
  obligationId: 'o-2',
  title: 'قسط 1',
  amount: 28000000,
  dueDate: '2027-01-25',
  settled: 0,
  stillOwed: 28000000,
  kind: 'forecast',
  state: 'open',
};
const NOTHING_OWED = { amount: 0, settled: 0, released: 0, stillOwed: 0, overdue: 0 };

const STATEMENT: AppCustomerStatement = {
  rows: [PREPAYMENT, INSTALMENT],
  firm: {
    amount: 44000000,
    settled: 13000000,
    released: 0,
    stillOwed: 31000000,
    overdue: 17000000,
  },
  forecast: { amount: 56000000, settled: 0, released: 0, stillOwed: 56000000, overdue: 0 },
  invoicesWithoutTerms: { count: 0, amount: 0 },
};

const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function render(
  statement: Partial<AppCustomerStatement> = {},
  balances: { creditBalance?: number; unallocated?: number } = {},
) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(CustomerStatement);
  fixture.componentRef.setInput('account', {
    detailCode: '02/1/002',
    creditBalance: 0,
    unallocated: 0,
    ...balances,
    statement: { ...STATEMENT, ...statement },
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const table = (name: string) => {
    const element = root.querySelector(`table[aria-label="${name}"]`);
    return {
      element,
      headers: [...(element?.querySelectorAll('thead th') ?? [])].map(text),
      rows: [...(element?.querySelectorAll('tbody tr') ?? [])].map((row) =>
        [...row.querySelectorAll('td')].map(text),
      ),
    };
  };
  return {
    fixture,
    root,
    rows: () => table('صورت‌حساب تعهدات'),
    totals: () => table('جمع تعهدات'),
  };
}

describe('CustomerStatement', () => {
  it('lists the obligations, firm and forecast, a zero as «۰»', async () => {
    const { root, rows } = await render();

    const region = root.querySelector('section[aria-labelledby]');
    expect(text(root.querySelector(`#${region?.getAttribute('aria-labelledby')}`))).toBe(
      'صورت‌حساب تعهدات',
    );
    expect(rows().headers).toEqual([
      'سررسید',
      'نوع',
      'پیش‌فاکتور',
      'تعهد',
      'روش پرداخت',
      'مبلغ',
      'تسویه‌شده',
      'باقی‌مانده',
      'وضعیت',
    ]);
    expect(rows().rows).toEqual([
      [
        '۱۴۰۵/۰۹/۱۵',
        'قطعی',
        '1405090801',
        'پیش‌پرداخت',
        'نقد/واریز، چک',
        '۳۰٬۰۰۰٬۰۰۰',
        '۱۳٬۰۰۰٬۰۰۰',
        '۱۷٬۰۰۰٬۰۰۰',
        'سررسیدگذشته',
      ],
      [
        '۱۴۰۵/۱۱/۰۵',
        'پیش‌بینی',
        '1405090801',
        'قسط 1',
        'نقد/واریز، چک',
        '۲۸٬۰۰۰٬۰۰۰',
        '۰',
        '۲۸٬۰۰۰٬۰۰۰',
        'باز',
      ],
    ]);
    // Its first column is a date, so a phone's card names it (`_stacked-table.scss`).
    expect(rows().element?.classList).toContain('table--labelled-title');
  });

  it('says a paid one is settled, and which one no total counts', async () => {
    const { rows } = await render({
      rows: [
        { ...PREPAYMENT, settled: 30000000, stillOwed: 0, state: 'settled' },
        { ...INSTALMENT, counted: false },
      ],
    });

    expect(rows().rows.map((row) => row[8])).toEqual(['تسویه‌شده', 'باز، در جمع نیامده']);
  });

  it('leads to each obligation’s pro-forma, or to the invoice it is of', async () => {
    const { root, rows } = await render({
      rows: [
        PREPAYMENT,
        {
          ...PREPAYMENT,
          obligationId: 'o-9',
          proformaReference: null,
          proformaNumber: null,
          invoiceReference: 'inv-10800',
          title: 'قسط 1 فاکتور 10800',
        },
        { ...PREPAYMENT, obligationId: 'o-3', proformaNumber: null },
      ],
    });

    expect(rows().rows.map((row) => row.slice(2, 4))).toEqual([
      ['1405090801', 'پیش‌پرداخت'],
      ['-', 'قسط 1 فاکتور 10800'],
      ['20-1405090801 (در نوسا یافت نشد)', 'پیش‌پرداخت'],
    ]);
    expect([...root.querySelectorAll('tbody a')].map((link) => link.getAttribute('href'))).toEqual([
      '/finance/proformas/20-1405090801',
      '/finance/invoices/inv-10800',
    ]);
  });

  it('totals the two kinds apart, «—» for zero', async () => {
    const { totals } = await render();

    expect(totals().headers).toEqual(['نوع', 'مبلغ', 'تسویه‌شده', 'باقی‌مانده', 'سررسیدگذشته']);
    expect(totals().rows).toEqual([
      ['قطعی', '۴۴٬۰۰۰٬۰۰۰', '۱۳٬۰۰۰٬۰۰۰', '۳۱٬۰۰۰٬۰۰۰', '۱۷٬۰۰۰٬۰۰۰'],
      ['پیش‌بینی', '۵۶٬۰۰۰٬۰۰۰', '—', '۵۶٬۰۰۰٬۰۰۰', '—'],
    ]);
  });

  it('adds what a close released, in the totals and in words', async () => {
    const { root, totals } = await render({
      rows: [
        { ...PREPAYMENT, settled: 6000000, released: 24000000, stillOwed: 0, state: 'settled' },
      ],
      firm: { ...NOTHING_OWED, amount: 30000000, settled: 6000000, released: 24000000 },
      forecast: NOTHING_OWED,
    });

    expect(totals().headers[3]).toBe('آزادشده');
    expect(totals().rows).toEqual([
      ['قطعی', '۳۰٬۰۰۰٬۰۰۰', '۶٬۰۰۰٬۰۰۰', '۲۴٬۰۰۰٬۰۰۰', '—', '—'],
      ['پیش‌بینی', '—', '—', '—', '—', '—'],
    ]);
    expect([...root.querySelectorAll('.releases li')].map(text)).toEqual([
      'پیش‌پرداخت پیش‌فاکتور 1405090801 — آزادشده با مختومه شدن: ۲۴٬۰۰۰٬۰۰۰',
    ]);
  });

  it.each([
    [{ creditBalance: 7000000 }, ['تخصیص‌نیافته: —', 'اعتبار مصرف‌نشده: ۷٬۰۰۰٬۰۰۰ ریال']],
    [{ unallocated: 15000000 }, ['تخصیص‌نیافته: ۱۵٬۰۰۰٬۰۰۰ ریال', 'اعتبار مصرف‌نشده: —']],
  ])('says money that settles nothing yet is not subtracted (%o)', async (balances, lines) => {
    const { root } = await render({}, balances);

    expect([...root.querySelectorAll('.statement__waiting li')].map(text)).toEqual(lines);
    expect(text(root)).toContain(NOT_SUBTRACTED);
  });

  it('says nothing of money or invoices with none to speak of', async () => {
    const { root } = await render();

    expect(text(root)).not.toContain(NOT_SUBTRACTED);
    expect(text(root)).not.toContain('شرایط تسویه ندارد');
  });

  it('says nothing is owed, and still which invoices have no terms yet', async () => {
    const { root, rows, totals } = await render({
      rows: [],
      firm: NOTHING_OWED,
      forecast: NOTHING_OWED,
      invoicesWithoutTerms: { count: 1, amount: 50000000 },
    });

    expect(text(root)).toContain('تعهدی ندارد.');
    expect(text(root)).toContain(
      '۱ فاکتور این مشتری به مبلغ ۵۰٬۰۰۰٬۰۰۰ ریال شرایط تسویه ندارد و در این صورت‌حساب نیامده است.',
    );
    expect(rows().element).toBeNull();
    expect(totals().element).toBeNull();
  });

  // Issue 193.
  describe('an opening obligation', () => {
    const OPENING: AppStatementRow = {
      ...PREPAYMENT,
      proformaReference: null,
      proformaNumber: null,
      obligationId: 'oo-1',
      title: 'تعهد اولیه',
      opening: true,
      openingDueDate: '2026-12-06',
      methods: [],
      settled: 0,
      stillOwed: 30000000,
    };
    const UNDO = 'برگشت تعهد اولیه';
    const undoButtons = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLButtonElement>('tbody button')].filter(
        (button) => button.getAttribute('aria-label') === UNDO,
      );

    it('reads «حساب قبلی», «تعهد اولیه» and «—» for methods, and links nowhere', async () => {
      const { root, rows } = await render({ rows: [OPENING] });

      expect(rows().rows[0].slice(2, 5)).toEqual(['حساب قبلی', 'تعهد اولیه', '—']);
      expect(root.querySelector('tbody a')).toBeNull();
    });

    it('offers its undo, while nothing settles it, to who may, in a column of its own', async () => {
      const { root, rows, fixture } = await render({
        rows: [OPENING, { ...OPENING, obligationId: 'oo-2', settled: 1 }, PREPAYMENT],
      });
      const undone: AppStatementRow[] = [];
      fixture.componentInstance.undoOpening.subscribe((row) => undone.push(row));
      fixture.componentRef.setInput('mayUndoOpening', true);
      await fixture.whenStable();

      expect(rows().headers.at(-1)).toBe('اقدامات');
      expect(rows().rows.map((row) => row.length)).toEqual([10, 10, 10]);
      expect(undoButtons(root)).toHaveLength(1);
      // An empty cell is left out of a phone's card, which would otherwise draw it as a footer.
      expect(
        [...root.querySelectorAll('tbody td.cell-pinned')].map((cell) => cell.matches(':empty')),
      ).toEqual([false, true, true]);
      const [button] = undoButtons(root);
      // Two rows may offer the same name, so each is described by its amount and due date.
      const description = button.getAttribute('aria-describedby') ?? '';
      expect(description.split(' ').map((id) => text(root.querySelector(`[id="${id}"]`)))).toEqual([
        '۳۰٬۰۰۰٬۰۰۰',
        '۱۴۰۵/۰۹/۱۵',
      ]);
      button.click();
      expect(undone.map((row) => row.obligationId)).toEqual(['oo-1']);
    });

    it.each([
      ['for one who may not', false, OPENING],
      ['with nothing to undo', true, PREPAYMENT],
    ])('has no actions column %s', async (_case, may, row) => {
      const { rows, fixture } = await render({ rows: [row] });
      fixture.componentRef.setInput('mayUndoOpening', may);
      await fixture.whenStable();

      expect(rows().headers).toHaveLength(9);
    });
  });
});
