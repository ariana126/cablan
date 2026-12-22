import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { AccountAmountDialog } from './account-amount-dialog';
import { AccountReasonDialog } from './account-reason-dialog';
import { AccountSettleDialog } from './account-settle-dialog';
import { CustomerAccountPage } from './customer-account-page';

const ACCOUNT_URL = '/api/finance/customer-account';

const RECEIPT_REF = {
  reference: 'rcp-520-1',
  label: 'دریافت سند 520',
  description: 'واریز به ملی 6007',
  inNosa: true,
};
const OBLIGATION_REF = {
  proformaReference: '20-1405090801',
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  obligationId: 'o-1',
  title: 'پیش‌پرداخت',
};

/** «الکتریک پارس» — a line, a split cheque, a receipt Nosa lost, one allocation and some credit. */
const ACCOUNT = {
  detailCode: '02/1/002',
  name: 'الکتریک پارس',
  version: 4,
  openingCredit: 5000000,
  creditBalance: 12000000,
  unallocated: 27000000,
  firmOutstanding: 36776000,
  flags: ['unallocated-receipt', 'receipt-mismatch'],
  receipts: [
    {
      reference: 'rcp-520-1',
      kind: 'cash',
      inNosa: true,
      date: '2026-12-15',
      voucherNumber: '520',
      description: 'واریز به ملی 6007',
      cheque: null,
      amount: 20000000,
      allocated: 13000000,
      toCredit: 0,
      unallocated: 7000000,
      setAside: null,
      flags: [],
      canAllocate: true,
      canMoveToCredit: true,
      canSetAside: false,
      canBringBack: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
    {
      reference: 'chq-530-594227',
      kind: 'cheque',
      inNosa: true,
      date: '2026-12-16',
      voucherNumber: '530',
      description: null,
      cheque: {
        number: '594227',
        bank: null,
        dueDate: '2027-01-22',
        state: 'in-collection',
        bouncedOn: null,
      },
      amount: 20000000,
      allocated: 0,
      toCredit: 0,
      unallocated: 20000000,
      setAside: null,
      flags: [],
      canAllocate: true,
      canMoveToCredit: true,
      canSetAside: true,
      canBringBack: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
    {
      reference: 'rcp-410-1',
      kind: null,
      inNosa: false,
      date: null,
      voucherNumber: null,
      description: null,
      cheque: null,
      amount: null,
      allocated: 0,
      toCredit: 0,
      unallocated: 0,
      setAside: { by: 'فرهادی', at: '2026-12-17T08:00:00.000Z', reason: 'مس' },
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canSetAside: false,
      canBringBack: true,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    },
  ],
  obligations: [
    {
      ...OBLIGATION_REF,
      amount: 49776000,
      dueDate: '2026-12-13',
      methods: ['cash', 'cheque'],
      settled: 13000000,
      stillOwed: 36776000,
    },
  ],
  settlements: [
    {
      id: 'a-1',
      kind: 'allocation',
      amount: 13000000,
      at: '2026-12-17T09:30:00.000Z',
      by: 'فرهادی',
      receipt: RECEIPT_REF,
      obligation: OBLIGATION_REF,
    },
  ],
  history: [
    {
      action: 'allocate',
      by: 'فرهادی',
      at: '2026-12-17T09:30:00.000Z',
      reason: null,
      amount: 13000000,
      receipt: RECEIPT_REF,
      obligation: OBLIGATION_REF,
    },
  ],
};

/** Finance area 5: the split cheque bounced, 8,000,000 of it allocated, nothing decided yet. */
const BOUNCED_CHEQUE = {
  ...ACCOUNT.receipts[1],
  cheque: {
    number: '594227',
    bank: null,
    dueDate: '2026-12-19',
    state: 'bounced',
    bouncedOn: '2026-12-23',
  },
  allocated: 8000000,
  unallocated: 0,
  flags: ['bounced-cheque'],
  canAllocate: false,
  canMoveToCredit: false,
  canSetAside: false,
  canReturnToUnpaid: true,
  canAwaitCollection: true,
};
const BOUNCED_ACCOUNT = { ...ACCOUNT, flags: ['bounced-cheque'], receipts: [BOUNCED_CHEQUE] };

const RETURN_TO_UNPAID = 'برگشت چک 594227 به پرداخت‌نشده';
const AWAIT_COLLECTION = 'در انتظار وصول چک 594227';

const EMPTY_ACCOUNT = {
  ...ACCOUNT,
  name: null,
  detailCode: '02/5/700',
  creditBalance: 0,
  flags: [],
  receipts: [],
  obligations: [],
  settlements: [],
  history: [],
};

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function setUp(role: Role = Role.sales_accountant) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  await signInAs(role, httpMock);
  const fixture = TestBed.createComponent(CustomerAccountPage);
  fixture.componentRef.setInput('detailCode', '02/1/002');
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;

  const region = (name: string) =>
    [...root.querySelectorAll<HTMLElement>('section[aria-labelledby]')].find(
      (section) => text(root.querySelector(`#${section.getAttribute('aria-labelledby')}`)) === name,
    );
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
  const button = (name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const facts = () => {
    const terms = [...root.querySelectorAll('dl dt')].map(text);
    const values = [...root.querySelectorAll('dl dd')].map(text);
    return terms.map((term, index) => [term, values[index]]);
  };

  return {
    fixture,
    root,
    httpMock,
    region,
    table,
    button,
    facts,
    async answer(body: object = ACCOUNT) {
      httpMock.expectOne((request) => request.url === ACCOUNT_URL).flush(body);
      await fixture.whenStable();
    },
  };
}

describe('CustomerAccountPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
  });

  it('reads the account by its detail code, a progress bar meanwhile', async () => {
    const { root, httpMock, fixture } = await setUp();

    expect(root.querySelector('[role="progressbar"]')).not.toBeNull();
    const request = httpMock.expectOne((candidate) => candidate.url === ACCOUNT_URL);
    expect(request.request.params.get('detailCode')).toBe('02/1/002');
    request.flush(ACCOUNT);
    await fixture.whenStable();

    expect(root.querySelector('[role="progressbar"]')).toBeNull();
    expect(text(root.querySelector('h1'))).toBe('حساب مشتری الکتریک پارس (02/1/002)');
  });

  it('states its four balances as the page’s one list of facts', async () => {
    const { answer, facts } = await setUp();
    await answer();

    expect(facts()).toEqual([
      ['اعتبار حساب (ریال)', '۱۲٬۰۰۰٬۰۰۰'],
      ['اعتبار اولیه (ریال)', '۵٬۰۰۰٬۰۰۰'],
      ['دریافت تخصیص‌نیافته (ریال)', '۲۷٬۰۰۰٬۰۰۰'],
      ['تعهد قطعی باقی‌مانده (ریال)', '۳۶٬۷۷۶٬۰۰۰'],
    ]);
  });

  it('lists its flags with their follow-ups in «هشدارها», only when flagged', async () => {
    const flagged = await setUp();
    await flagged.answer();

    const items = [...(flagged.region('هشدارها')?.querySelectorAll('li') ?? [])].map(text);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('دریافت تخصیص‌نیافته');
    expect(items[1]).toContain('مغایرت دریافت');
  });

  it('has no «هشدارها» for an account with nothing to follow up', async () => {
    const { answer, region } = await setUp();
    await answer({ ...ACCOUNT, flags: [] });

    expect(region('هشدارها')).toBeUndefined();
  });

  it('lists the receipts in the contract’s columns, «-» for nothing', async () => {
    const { answer, table } = await setUp();
    await answer();

    const receipts = table('دریافت‌ها');
    expect(receipts.headers).toEqual([
      'تاریخ',
      'نوع',
      'شرح',
      'سند',
      'شماره چک',
      'بانک',
      'سررسید چک',
      'وضعیت چک',
      'مبلغ',
      'تخصیص‌یافته',
      'به اعتبار',
      'مانده',
      'وضعیت',
      'هشدار',
      'اقدامات',
    ]);
    expect(receipts.rows.map((row) => row.slice(0, 14))).toEqual([
      [
        '۱۴۰۵/۰۹/۲۴',
        'نقد/واریز',
        'واریز به ملی 6007',
        '520',
        '-',
        '-',
        '-',
        '-',
        '۲۰٬۰۰۰٬۰۰۰',
        '۱۳٬۰۰۰٬۰۰۰',
        '۰',
        '۷٬۰۰۰٬۰۰۰',
        '-',
        '-',
      ],
      [
        '۱۴۰۵/۰۹/۲۵',
        'چک',
        '-',
        '530',
        '594227',
        '-',
        '۱۴۰۵/۱۱/۰۲',
        'در جریان وصول',
        '۲۰٬۰۰۰٬۰۰۰',
        '۰',
        '۰',
        '۲۰٬۰۰۰٬۰۰۰',
        '-',
        '-',
      ],
      [
        '-',
        '-',
        'rcp-410-1 (در نوسا یافت نشد)',
        '-',
        '-',
        '-',
        '-',
        '-',
        '-',
        '۰',
        '۰',
        '۰',
        'خارج از فرآیند فروش',
        'مغایرت دریافت — در نوسا یافت نشد',
      ],
    ]);
  });

  it('offers on each receipt exactly the actions it allows, named by its label', async () => {
    const { answer, button } = await setUp();
    await answer();

    expect(button('تخصیص دریافت سند 520')).toBeDefined();
    expect(button('انتقال دریافت سند 520 به اعتبار')).toBeDefined();
    expect(button('خارج کردن دریافت سند 520 از فرآیند فروش')).toBeUndefined();
    expect(button('خارج کردن چک 594227 از فرآیند فروش')).toBeDefined();
    expect(button('بازگرداندن دریافت rcp-410-1 به فرآیند فروش')).toBeDefined();
    expect(button('تخصیص دریافت rcp-410-1')).toBeUndefined();
  });

  // Finance area 5 (design §5.3–5.5).
  describe('a bounced cheque', () => {
    /** The open dialog, by its title. */
    const dialog = () => {
      const root = document.querySelector<HTMLElement>('mat-dialog-container')!;
      return {
        title: () => text(root.querySelector('h2')),
        alert: () => text(root.querySelector('[role="alert"]')),
        async submit(reason: string) {
          const field = root.querySelector('textarea')!;
          field.value = reason;
          field.dispatchEvent(new Event('input'));
          [...root.querySelectorAll('button')]
            .find((candidate) => text(candidate) === 'ثبت')!
            .click();
          await new Promise((resolve) => setTimeout(resolve));
        },
      };
    };

    afterEach(() => TestBed.inject(MatDialog).closeAll());

    it('says when it bounced, is flagged, and offers both decisions', async () => {
      const { answer, table, button, region } = await setUp();
      await answer(BOUNCED_ACCOUNT);

      const { headers, rows } = table('دریافت‌ها');
      expect(rows[0][headers.indexOf('وضعیت چک')]).toBe('برگشتی ۱۴۰۵/۱۰/۰۲');
      expect(rows[0][headers.indexOf('هشدار')]).toBe('چک برگشتی');
      expect(text(region('هشدارها'))).toContain('در انتظار وصول بگذارید.');
      expect(button(RETURN_TO_UNPAID)).toBeDefined();
      expect(button(AWAIT_COLLECTION)).toBeDefined();
    });

    it.each([
      [true, false],
      [false, true],
      [false, false],
    ])(
      'offers each decision only when the API allows it (%s, %s)',
      async (canReturnToUnpaid, canAwaitCollection) => {
        const { answer, button } = await setUp();
        await answer({
          ...BOUNCED_ACCOUNT,
          receipts: [{ ...BOUNCED_CHEQUE, canReturnToUnpaid, canAwaitCollection }],
        });

        expect(button(RETURN_TO_UNPAID) !== undefined).toBe(canReturnToUnpaid);
        expect(button(AWAIT_COLLECTION) !== undefined).toBe(canAwaitCollection);
      },
    );

    it.each([
      [RETURN_TO_UNPAID, 'cheque-returns'],
      [AWAIT_COLLECTION, 'cheque-waits'],
    ])('«%s» sends the reason, then the page reads the account again', async (name, route) => {
      const { answer, button, fixture, httpMock, table } = await setUp();
      await answer(BOUNCED_ACCOUNT);

      button(name)!.click();
      await fixture.whenStable();
      expect(dialog().title()).toBe(name);
      await dialog().submit(' مشتری نقد می‌دهد ');

      const post = httpMock.expectOne(`/api/finance/customer-account/${route}`);
      expect(post.request.body).toEqual({
        detailCode: '02/1/002',
        expectedVersion: 4,
        receiptReference: 'chq-530-594227',
        reason: 'مشتری نقد می‌دهد',
      });
      post.flush(null, { status: 204, statusText: 'No Content' });
      await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        httpMock.expectOne((request) => request.url === ACCOUNT_URL).flush(ACCOUNT);
      });
      await fixture.whenStable();

      const { headers, rows } = table('دریافت‌ها');
      expect(rows[1][headers.indexOf('وضعیت چک')]).toBe('در جریان وصول');
    });

    it('shows a refusal inside the open dialog, the page not read again', async () => {
      const { answer, button, fixture, httpMock } = await setUp();
      await answer(BOUNCED_ACCOUNT);

      button(RETURN_TO_UNPAID)!.click();
      await fixture.whenStable();
      await dialog().submit('مشتری نقد می‌دهد');
      httpMock
        .expectOne('/api/finance/customer-account/cheque-returns')
        .flush(
          { type: 'https://my-api-doc.dev/problems/credit-already-spent', status: 400 },
          { status: 400, statusText: 'Bad Request' },
        );
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();

      expect(dialog().alert()).toBe('این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.');
    });

    it('reads the account again when someone else wrote it meanwhile', async () => {
      const { answer, button, fixture, httpMock } = await setUp();
      await answer(BOUNCED_ACCOUNT);

      button(AWAIT_COLLECTION)!.click();
      await fixture.whenStable();
      await dialog().submit('قول وصول داد');
      httpMock
        .expectOne('/api/finance/customer-account/cheque-waits')
        .flush(
          { type: 'https://my-api-doc.dev/problems/customer-account-changed', status: 409 },
          { status: 409, statusText: 'Conflict' },
        );
      await vi.waitFor(() => {
        TestBed.inject(ApplicationRef).tick();
        httpMock.expectOne((request) => request.url === ACCOUNT_URL).flush(BOUNCED_ACCOUNT);
      });
      await fixture.whenStable();

      expect(dialog().alert()).toBe('این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.');
    });
  });

  it('lists the firm obligations, their settled share and what is still owed', async () => {
    const { answer, table } = await setUp();
    await answer();

    const obligations = table('تعهدات قطعی');
    expect(obligations.headers).toEqual([
      'پیش‌فاکتور',
      'تعهد',
      'مبلغ',
      'سررسید',
      'روش پرداخت',
      'تسویه‌شده',
      'باقی‌مانده',
    ]);
    expect(obligations.rows).toEqual([
      [
        '1405090801',
        'پیش‌پرداخت',
        '۴۹٬۷۷۶٬۰۰۰',
        '۱۴۰۵/۰۹/۲۲',
        'نقد/واریز، چک',
        '۱۳٬۰۰۰٬۰۰۰',
        '۳۶٬۷۷۶٬۰۰۰',
      ],
    ]);
  });

  // Finance area 3b: no pro-forma to name, so its title leads to the invoice.
  it('shows «-» for an invoice’s obligation, its title linking to the invoice', async () => {
    const { answer, table, root } = await setUp();
    await answer({
      ...ACCOUNT,
      obligations: [
        {
          ...ACCOUNT.obligations[0],
          proformaReference: null,
          proformaNumber: null,
          invoiceReference: 'inv-10800',
          invoiceNumber: null,
          title: 'قسط 1 فاکتور inv-10800',
        },
        ACCOUNT.obligations[0],
      ],
    });

    expect(table('تعهدات قطعی').rows.map((row) => row.slice(0, 2))).toEqual([
      ['-', 'قسط 1 فاکتور inv-10800'],
      ['1405090801', 'پیش‌پرداخت'],
    ]);
    const links = [...root.querySelectorAll('table[aria-label="تعهدات قطعی"] tbody a')].map(
      (link) => [text(link), link.getAttribute('href')],
    );
    expect(links).toEqual([
      ['قسط 1 فاکتور inv-10800', '/finance/invoices/inv-10800'],
      ['1405090801', '/finance/proformas/20-1405090801'],
    ]);
  });

  it('lists the active settlements, each with its undo', async () => {
    const { answer, table, button } = await setUp();
    await answer();

    const settlements = table('تسویه‌های فعال');
    expect(settlements.headers).toEqual(['تسویه', 'مبلغ', 'اقدامات']);
    expect(settlements.rows.map((row) => row.slice(0, 2))).toEqual([
      ['تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801', '۱۳٬۰۰۰٬۰۰۰'],
    ]);
    expect(button('برگشت تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801')).toBeDefined();
  });

  it('puts each row’s actions in a wrapper inside a real table cell, so the row’s line runs unbroken', async () => {
    const { answer, table } = await setUp();
    await answer();

    for (const name of ['دریافت‌ها', 'تسویه‌های فعال']) {
      const cells = [...(table(name).element?.querySelectorAll('tbody td:last-child') ?? [])];
      expect(cells.length).toBeGreaterThan(0);
      for (const cell of cells) {
        expect(cell.classList.contains('cell-actions')).toBe(false);
        const wrapper = cell.querySelector(':scope > .cell-actions');
        expect(wrapper).not.toBeNull();
        expect(cell.querySelectorAll('button').length).toBe(
          wrapper?.querySelectorAll('button').length,
        );
      }
    }
  });

  it('lists the history, newest first, «-» for no reason', async () => {
    const { answer, table } = await setUp();
    await answer();

    const history = table('سابقه');
    expect(history.headers).toEqual(['کاربر', 'تاریخ و زمان', 'تغییر', 'دلیل']);
    expect(history.rows).toEqual([
      [
        'فرهادی',
        '۱۴۰۵/۰۹/۲۶ ۱۳:۰۰',
        'تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801: ۱۳٬۰۰۰٬۰۰۰',
        '-',
      ],
    ]);
  });

  it('says so in each section with nothing in it, with no table', async () => {
    const { answer, table, region, root } = await setUp();
    await answer(EMPTY_ACCOUNT);

    for (const name of ['دریافت‌ها', 'تعهدات قطعی', 'تسویه‌های فعال', 'سابقه']) {
      expect(table(name).element).toBeNull();
    }
    expect(text(region('دریافت‌ها'))).toContain('دریافتی از تاریخ شروع ثبت نشده است.');
    expect(text(region('تعهدات قطعی'))).toContain('تعهد قطعی‌ای ندارد.');
    expect(text(region('تسویه‌های فعال'))).toContain('تسویه فعالی ندارد.');
    expect(text(root.querySelector('h1'))).toBe('حساب مشتری 02/5/700 (02/5/700)');
  });

  it('offers «تسویه از اعتبار» only with credit, and «ثبت اعتبار اولیه» to the System Admin alone', async () => {
    const accountant = await setUp(Role.sales_accountant);
    await accountant.answer();
    expect(accountant.button('تسویه از اعتبار')).toBeDefined();
    expect(accountant.button('ثبت اعتبار اولیه')).toBeUndefined();

    TestBed.resetTestingModule();
    const admin = await setUp(Role.system_admin);
    await admin.answer(EMPTY_ACCOUNT);
    expect(admin.button('تسویه از اعتبار')).toBeUndefined();
    expect(admin.button('ثبت اعتبار اولیه')).toBeDefined();
  });

  describe('its writes', () => {
    it('allocates a receipt through the settle dialog, naming the account and the version seen', async () => {
      const { answer, button, httpMock, fixture } = await setUp();
      await answer();
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(true),
      } as never);

      button('تخصیص دریافت سند 520')!.click();
      TestBed.inject(ApplicationRef).tick();

      const [component, config] = open.mock.calls[0];
      expect(component).toBe(AccountSettleDialog);
      const data = config!.data as {
        title: string;
        fact: { label: string; amount: number };
        send: (rows: object[]) => { subscribe(): void };
      };
      expect(data.title).toBe('تخصیص دریافت سند 520');
      expect(data.fact).toEqual({ label: 'مانده دریافت (ریال)', amount: 7000000 });

      httpMock.expectOne((request) => request.url === ACCOUNT_URL).flush(ACCOUNT);
      await fixture.whenStable();

      data
        .send([{ proformaReference: '20-1405090801', obligationId: 'o-1', amount: 1 }])
        .subscribe();
      const post = httpMock.expectOne('/api/finance/customer-account/allocations');
      expect(post.request.body).toEqual({
        detailCode: '02/1/002',
        expectedVersion: 4,
        receiptReference: 'rcp-520-1',
        rows: [{ proformaReference: '20-1405090801', obligationId: 'o-1', amount: 1 }],
      });
      post.flush(null);
    });

    it.each([
      ['انتقال دریافت سند 520 به اعتبار', AccountAmountDialog],
      ['خارج کردن چک 594227 از فرآیند فروش', AccountReasonDialog],
      ['بازگرداندن دریافت rcp-410-1 به فرآیند فروش', AccountReasonDialog],
      ['برگشت تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801', AccountReasonDialog],
      ['تسویه از اعتبار', AccountSettleDialog],
    ])('opens «%s» titled as its button', async (name, dialog) => {
      const { answer, button } = await setUp();
      await answer();
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(undefined),
      } as never);

      button(name)!.click();

      expect(open.mock.calls[0][0]).toBe(dialog);
      expect((open.mock.calls[0][1]!.data as { title: string }).title).toBe(name);
    });

    it('opens the opening credit with the current one', async () => {
      const { answer, button } = await setUp(Role.system_admin);
      await answer();
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(undefined),
      } as never);

      button('ثبت اعتبار اولیه')!.click();

      expect(open.mock.calls[0][0]).toBe(AccountAmountDialog);
      expect(open.mock.calls[0][1]!.data).toMatchObject({
        title: 'ثبت اعتبار اولیه',
        amountLabel: 'اعتبار اولیه (ریال)',
        initialAmount: 5000000,
        allowZero: true,
        withReason: true,
      });
    });
  });

  it('says Nosa is out of reach on a 503 `sales-data-unavailable`', async () => {
    const { httpMock, fixture, root } = await setUp();
    httpMock
      .expectOne((request) => request.url === ACCOUNT_URL)
      .flush(
        {
          type: 'https://my-api-doc.dev/problems/sales-data-unavailable',
          title: 'Sales Data Unavailable',
          status: 503,
        },
        { status: 503, statusText: 'Service Unavailable' },
      );
    await fixture.whenStable();

    expect(text(root.querySelector('[role="alert"]'))).toContain('اطلاعات نوسا در دسترس نیست.');
  });

  it('renders the not-found page in place for a code no account has', async () => {
    const { httpMock, fixture, root } = await setUp();
    httpMock
      .expectOne((request) => request.url === ACCOUNT_URL)
      .flush(
        {
          type: 'https://my-api-doc.dev/problems/customer-account-not-found',
          title: 'Not Found',
          status: 404,
        },
        { status: 404, statusText: 'Not Found' },
      );
    await fixture.whenStable();

    expect(root.querySelector('app-not-found-page')).not.toBeNull();
  });
});
