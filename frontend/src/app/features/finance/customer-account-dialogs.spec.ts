import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AppAccountObligation } from '../../core/finance/customer-accounts-gateway';
import { AccountAmountDialog, AccountAmountDialogData } from './account-amount-dialog';
import { AccountReasonDialog, AccountReasonDialogData } from './account-reason-dialog';
import { AccountSettleDialog, AccountSettleDialogData } from './account-settle-dialog';

const refusal = (type: string, status: number) =>
  throwError(
    () =>
      new HttpErrorResponse({
        status,
        error: { type: `https://my-api-doc.dev/problems/${type}`, title: type, status },
      }),
  );

const PREPAYMENT: AppAccountObligation = {
  proformaReference: '20-1405090801',
  proformaNumber: '1405090801',
  invoiceReference: null,
  invoiceNumber: null,
  obligationId: 'o-1',
  title: 'پیش‌پرداخت',
  opening: false,
  openingDueDate: null,
  amount: 49776000,
  dueDate: '2026-12-13',
  methods: ['cash', 'cheque'],
  settled: 0,
  released: 0,
  stillOwed: 49776000,
};

const INSTALMENT: AppAccountObligation = {
  ...PREPAYMENT,
  proformaReference: '20-1405091401',
  proformaNumber: null,
  obligationId: 'o-2',
  title: 'قسط 1 فاکتور 10347',
  amount: 20000000,
  dueDate: '2027-01-10',
  methods: ['credit'],
  settled: 5000000,
  released: 0,
  stillOwed: 15000000,
};

const SETTLED: AppAccountObligation = {
  ...PREPAYMENT,
  obligationId: 'o-3',
  title: 'پیش‌پرداخت دوم',
  settled: 49776000,
  released: 0,
  stillOwed: 0,
};

/** Finance area 3b: an invoice's own instalment, due the same day as the pro-forma's prepayment. */
const OF_INVOICE: AppAccountObligation = {
  ...PREPAYMENT,
  proformaReference: null,
  proformaNumber: null,
  invoiceReference: 'inv-10800',
  invoiceNumber: '10800',
  obligationId: 'o-9',
  title: 'قسط 1 فاکتور 10800',
  amount: 20000000,
  stillOwed: 20000000,
};

async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function render<T, D>(component: Type<T>, data: D) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;

  const button = (name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const field = (label: string) =>
    root.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`) ??
    [...root.querySelectorAll<HTMLElement>('mat-form-field')]
      .find(
        (formField) => text(formField.querySelector('mat-label')).replace(/\s*\*$/, '') === label,
      )
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ??
    null;
  const facts = () => {
    const terms = [...root.querySelectorAll('dl dt')].map(text);
    const values = [...root.querySelectorAll('dl dd')].map(text);
    return terms.map((term, index) => [term, values[index]]);
  };

  return {
    fixture,
    root,
    close,
    button,
    field,
    facts,
    alert: () => text(root.querySelector('[role="alert"]')),
    async type(input: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
    async submit() {
      button('ثبت')!.click();
      await settle(fixture);
    },
  };
}

describe('AccountSettleDialog', () => {
  const allocate = (
    send = vi.fn((): Observable<void> => of(undefined)),
    obligations: AppAccountObligation[] = [INSTALMENT, SETTLED, PREPAYMENT],
  ) => {
    const changed = vi.fn();
    const data: AccountSettleDialogData = {
      title: 'تخصیص دریافت سند 520',
      subtitle: 'حساب مشتری الکتریک پارس (02/1/002)',
      fact: { label: 'مانده دریافت (ریال)', amount: 20000000 },
      obligations,
      send,
      changed,
    };
    return { ...render(AccountSettleDialog, data), send, changed };
  };

  it('is titled as its button, and states what there is to settle from', () => {
    const { root, facts } = allocate();

    expect(text(root.querySelector('app-dialog-head h2'))).toBe('تخصیص دریافت سند 520');
    expect(facts()).toEqual([
      ['مانده دریافت (ریال)', '۲۰٬۰۰۰٬۰۰۰'],
      ['جمع (ریال)', '۰'],
    ]);
  });

  it('lists the firm obligations still owed by due date, then pro-forma number', () => {
    const { root } = allocate();
    const table = root.querySelector('table[aria-label="تعهدات قابل تخصیص"]');

    expect([...(table?.querySelectorAll('thead th') ?? [])].map(text)).toEqual([
      'پیش‌فاکتور',
      'تعهد',
      'سررسید',
      'باقی‌مانده',
      'روش پرداخت',
      'مبلغ',
    ]);
    const rows = [...(table?.querySelectorAll('tbody tr') ?? [])].map((row) =>
      [...row.querySelectorAll('td')].slice(0, 5).map(text),
    );
    expect(rows).toEqual([
      ['1405090801', 'پیش‌پرداخت', '۱۴۰۵/۰۹/۲۲', '۴۹٬۷۷۶٬۰۰۰', 'نقد/واریز، چک'],
      [
        '20-1405091401 (در نوسا یافت نشد)',
        'قسط 1 فاکتور 10347',
        '۱۴۰۵/۱۰/۲۰',
        '۱۵٬۰۰۰٬۰۰۰',
        'اعتبار حساب مشتری',
      ],
    ]);
  });

  it('sums what is typed as it is typed, and sends only the rows with an amount', async () => {
    const { field, facts, type, submit, send, close } = allocate();

    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '13,000,000');
    await type(field('مبلغ قسط 1 فاکتور 10347 پیش‌فاکتور 20-1405091401'), '۲۰۰۰۰۰۰');
    expect(facts()[1]).toEqual(['جمع (ریال)', '۱۵٬۰۰۰٬۰۰۰']);

    await type(field('مبلغ قسط 1 فاکتور 10347 پیش‌فاکتور 20-1405091401'), '');
    await submit();

    expect(send).toHaveBeenCalledWith([
      { proformaReference: '20-1405090801', obligationId: 'o-1', amount: 13000000 },
    ]);
    expect(close).toHaveBeenCalledWith(true);
  });

  // Finance area 3b.
  it('settles an invoice’s obligation by the invoice, beside a pro-forma’s by the pro-forma', async () => {
    const { root, field, type, submit, send } = allocate(undefined, [PREPAYMENT, OF_INVOICE]);

    expect(
      [...root.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].slice(0, 2).map(text),
      ),
    ).toEqual([
      ['-', 'قسط 1 فاکتور 10800'],
      ['1405090801', 'پیش‌پرداخت'],
    ]);

    await type(field('مبلغ قسط 1 فاکتور 10800'), '5000000');
    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '1000000');
    await submit();

    expect(send).toHaveBeenCalledWith([
      { invoiceReference: 'inv-10800', obligationId: 'o-9', amount: 5000000 },
      { proformaReference: '20-1405090801', obligationId: 'o-1', amount: 1000000 },
    ]);
  });

  it('settles an opening obligation as one (issue 193)', async () => {
    const opening: AppAccountObligation = {
      ...OF_INVOICE,
      invoiceReference: null,
      invoiceNumber: null,
      obligationId: 'oo-1',
      title: 'تعهد اولیه',
      opening: true,
      openingDueDate: '2026-12-13',
      methods: [],
    };
    const later = { ...opening, obligationId: 'oo-2', openingDueDate: '2027-01-04' };
    const { root, field, type, submit, send } = allocate(undefined, [opening, later]);
    const cells = [...root.querySelectorAll('tbody tr:first-child td')].slice(0, 5).map(text);

    expect(cells).toEqual(['حساب قبلی', 'تعهد اولیه', '۱۴۰۵/۰۹/۲۲', '۲۰٬۰۰۰٬۰۰۰', '—']);
    await type(field('مبلغ تعهد اولیه حساب قبلی سررسید ۱۴۰۵/۱۰/۱۴'), '5,000');
    await submit();

    expect(send).toHaveBeenCalledWith([{ opening: true, obligationId: 'oo-2', amount: 5000 }]);
  });

  it('tells two amount fields of one name apart by what each row still owes', async () => {
    const opening: AppAccountObligation = {
      ...OF_INVOICE,
      invoiceReference: null,
      invoiceNumber: null,
      obligationId: 'oo-1',
      title: 'تعهد اولیه',
      opening: true,
      openingDueDate: PREPAYMENT.dueDate,
    };
    const second = { ...opening, obligationId: 'oo-2', stillOwed: 7000000 };
    const { root } = allocate(undefined, [opening, second]);

    const described = [...root.querySelectorAll('tbody input')].map((input) =>
      (input.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => text(root.querySelector(`[id="${id}"]`)))
        .join(' '),
    );
    expect(described).toEqual(['۲۰٬۰۰۰٬۰۰۰', '۷٬۰۰۰٬۰۰۰']);
  });

  it('lists an opening obligation after the others due the same day, as the statement does', () => {
    const opening: AppAccountObligation = {
      ...OF_INVOICE,
      invoiceReference: null,
      invoiceNumber: null,
      obligationId: 'oo-1',
      title: 'تعهد اولیه',
      opening: true,
      openingDueDate: PREPAYMENT.dueDate,
    };
    const { root } = allocate(undefined, [opening, PREPAYMENT, OF_INVOICE]);

    expect(
      [...root.querySelectorAll('tbody tr')].map((row) => text(row.querySelectorAll('td')[1])),
    ).toEqual(['قسط 1 فاکتور 10800', 'پیش‌پرداخت', 'تعهد اولیه']);
  });

  it('groups an allocation row as it is typed', async () => {
    const { field, facts, type, submit, send } = allocate();
    const amount = field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801');

    await type(amount, '7000000');

    expect(amount!.value).toBe('۷٬۰۰۰٬۰۰۰');
    expect(facts()[1]).toEqual(['جمع (ریال)', '۷٬۰۰۰٬۰۰۰']);
    await submit();
    expect(send).toHaveBeenCalledWith([
      { proformaReference: '20-1405090801', obligationId: 'o-1', amount: 7000000 },
    ]);
  });

  it('asks for an amount when none is typed, and sends nothing', async () => {
    const { submit, send, alert } = allocate();

    await submit();

    expect(send).not.toHaveBeenCalled();
    expect(alert()).toBe('دست کم برای یک تعهد مبلغ بنویسید.');
  });

  it('refuses an amount that is not a whole number above zero, on its field', async () => {
    const { root, field, type, submit, send } = allocate();

    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '0');
    await submit();

    expect(send).not.toHaveBeenCalled();
    expect(text(root.querySelector('mat-error'))).toBe('مبلغ باید بیشتر از صفر باشد.');
  });

  it('shows a refusal in its alert and stays open', async () => {
    const { field, type, submit, close, alert } = allocate(
      vi.fn(() => refusal('receipt-amount-exceeded', 400)),
    );

    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '30000000');
    await submit();

    expect(alert()).toBe('مبلغ بیش از مانده این دریافت است.');
    expect(close).not.toHaveBeenCalled();
  });

  it('says a cheque that bounced meanwhile can’t be allocated', async () => {
    const { field, type, submit, close, alert, changed } = allocate(
      vi.fn(() => refusal('cheque-bounced', 400)),
    );

    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '1000');
    await submit();

    expect(alert()).toBe('این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.');
    expect(close).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('has the page read the account again when someone else wrote it, and sends no more', async () => {
    const { field, type, submit, changed, button, alert } = allocate(
      vi.fn(() => refusal('customer-account-changed', 409)),
    );

    await type(field('مبلغ پیش‌پرداخت پیش‌فاکتور 1405090801'), '1000');
    await submit();

    expect(changed).toHaveBeenCalledTimes(1);
    expect(alert()).toBe('این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.');
    expect(button('ثبت')!.disabled).toBe(true);
  });
});

describe('AccountAmountDialog', () => {
  const amountDialog = (
    fields: Partial<AccountAmountDialogData> = {},
    send = vi.fn((): Observable<void> => of(undefined)),
  ) => {
    const changed = vi.fn();
    const data: AccountAmountDialogData = {
      title: 'انتقال دریافت سند 520 به اعتبار',
      subtitle: 'حساب مشتری الکتریک پارس (02/1/002)',
      amountLabel: 'مبلغ (ریال)',
      initialAmount: 7000000,
      allowZero: false,
      withReason: false,
      send,
      changed,
      ...fields,
    };
    return { ...render(AccountAmountDialog, data), send, changed };
  };

  it('opens with the amount there is, and sends it', async () => {
    const { field, submit, send, close, root } = amountDialog();

    expect(text(root.querySelector('app-dialog-head h2'))).toBe('انتقال دریافت سند 520 به اعتبار');
    expect((field('مبلغ (ریال)') as HTMLInputElement).value).toBe('۷٬۰۰۰٬۰۰۰');
    expect(field('دلیل')).toBeNull();

    await submit();

    expect(send).toHaveBeenCalledWith(7000000, null);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('groups the amount as it is typed and sends the same amount', async () => {
    const { field, type, submit, send } = amountDialog();

    await type(field('مبلغ (ریال)'), '125000000');

    expect(field('مبلغ (ریال)')!.value).toBe('۱۲۵٬۰۰۰٬۰۰۰');
    await submit();
    expect(send).toHaveBeenCalledWith(125000000, null);
  });

  it('still says a decimal amount is wrong, leaving it as typed', async () => {
    const { field, type, submit, send, root } = amountDialog();

    await type(field('مبلغ (ریال)'), '12.5');
    await submit();

    expect(field('مبلغ (ریال)')!.value).toBe('12.5');
    expect(text(root.querySelector('mat-error'))).toBe('مبلغ را با رقم و بدون اعشار بنویسید.');
    expect(send).not.toHaveBeenCalled();
  });

  it('asks for an amount above zero', async () => {
    const { field, type, submit, send, root } = amountDialog();

    await type(field('مبلغ (ریال)'), '');
    await submit();
    expect(text(root.querySelector('mat-error'))).toBe('مبلغ را وارد کنید.');

    await type(field('مبلغ (ریال)'), '12.5');
    await submit();
    expect(text(root.querySelector('mat-error'))).toBe('مبلغ را با رقم و بدون اعشار بنویسید.');
    expect(send).not.toHaveBeenCalled();
  });

  it('takes zero and a required reason for the opening credit', async () => {
    const { field, type, submit, send, root } = amountDialog({
      title: 'ثبت اعتبار اولیه',
      amountLabel: 'اعتبار اولیه (ریال)',
      initialAmount: 25000000,
      allowZero: true,
      withReason: true,
    });
    expect(field('اعتبار اولیه (ریال)')!.value).toBe('۲۵٬۰۰۰٬۰۰۰');

    await type(field('اعتبار اولیه (ریال)'), '0');
    await submit();
    expect(text(root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');
    expect(send).not.toHaveBeenCalled();

    await type(field('دلیل'), '  اصلاح مانده ابتدای دوره ');
    await submit();
    expect(send).toHaveBeenCalledWith(0, 'اصلاح مانده ابتدای دوره');
  });

  it('shows a refusal in its alert', async () => {
    const { submit, alert, close } = amountDialog(
      {},
      vi.fn(() => refusal('receipt-not-to-sales', 400)),
    );

    await submit();

    expect(alert()).toBe('این دریافت به فروش تخصیص نیافته است.');
    expect(close).not.toHaveBeenCalled();
  });

  it('says a cheque that bounced meanwhile can’t be moved to credit', async () => {
    const { submit, alert, close } = amountDialog(
      {},
      vi.fn(() => refusal('cheque-bounced', 400)),
    );

    await submit();

    expect(alert()).toBe('این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.');
    expect(close).not.toHaveBeenCalled();
  });
});

describe('AccountReasonDialog', () => {
  const reasonDialog = (send = vi.fn((): Observable<void> => of(undefined))) => {
    const changed = vi.fn();
    const data: AccountReasonDialogData = {
      title: 'برگشت تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801',
      subtitle: 'حساب مشتری الکتریک پارس (02/1/002)',
      intro: 'مبلغ این تخصیص به مانده دریافت برمی‌گردد.',
      send,
      changed,
    };
    return { ...render(AccountReasonDialog, data), send, changed };
  };

  it('is titled as its button, needs a reason and sends it trimmed', async () => {
    const { root, field, type, submit, send, close } = reasonDialog();

    expect(text(root.querySelector('app-dialog-head h2'))).toBe(
      'برگشت تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801',
    );
    await submit();
    expect(send).not.toHaveBeenCalled();
    expect(text(root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');

    await type(field('دلیل'), ' اشتباه در تخصیص ');
    await submit();
    expect(send).toHaveBeenCalledWith('اشتباه در تخصیص');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('puts the server’s missing reason on the field, and any other refusal in the alert', async () => {
    const { field, type, submit, alert } = reasonDialog(
      vi.fn(() => refusal('credit-already-spent', 400)),
    );

    await type(field('دلیل'), 'x');
    await submit();

    expect(alert()).toBe('این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.');
  });

  it.each([
    'customer-account-changed',
    'return-decision-not-found',
    'settlement-already-undone',
    'returned-forecast-converted',
  ])(
    'has the page read the account again once overtaken, and sends no more (%s)',
    async (problem) => {
      const { field, type, submit, changed, button } = reasonDialog(
        vi.fn(() => refusal(problem, 409)),
      );

      await type(field('دلیل'), 'x');
      await submit();

      expect(changed).toHaveBeenCalled();
      expect(button('ثبت')!.disabled).toBe(true);
    },
  );
});
