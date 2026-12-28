import { describe, expect, it } from 'vitest';

import {
  AppAccountEntry,
  AppCustomerAccount,
  AppReceipt,
  AppSettlement,
} from '../../core/finance/customer-accounts-gateway';
import { AppObligationSettlement } from '../../core/finance/proformas-gateway';
import {
  ACCOUNT_FLAG_FIXES,
  accountFlagsText,
  accountHeading,
  allocateTitle,
  amountFieldLabel,
  awaitCollectionTitle,
  chequeStateText,
  historyEntryText,
  moveToCreditTitle,
  obligationMethodsText,
  obligationSourceText,
  parseRialAmount,
  proformaNumberText,
  receiptDescriptionText,
  receiptFlagsText,
  receiptKindText,
  receiptLabels,
  returnToUnpaidTitle,
  settlementText,
  undoSettlementTitle,
} from './account-labels';

const NOTHING_OWED = { amount: 0, settled: 0, released: 0, stillOwed: 0, overdue: 0 };

const RECEIPT: AppReceipt = {
  reference: 'rcp-520-1',
  kind: 'cash',
  inNosa: true,
  date: '2026-12-15',
  voucherNumber: '520',
  description: 'واریز به ملی 6007',
  cheque: null,
  amount: 20000000,
  allocated: 0,
  toCredit: 0,
  unallocated: 20000000,
  flags: [],
  canAllocate: true,
  canMoveToCredit: true,
  canReturnToUnpaid: false,
  canAwaitCollection: false,
};

const CHEQUE: AppReceipt = {
  ...RECEIPT,
  reference: 'chq-530-594227',
  kind: 'cheque',
  voucherNumber: '530',
  description: null,
  cheque: {
    number: '594227',
    bank: null,
    dueDate: '2027-01-22',
    state: 'in-hand',
    bouncedOn: null,
  },
};

const GONE: AppReceipt = {
  ...RECEIPT,
  reference: 'rcp-410-1',
  kind: null,
  inNosa: false,
  date: null,
  voucherNumber: null,
  description: null,
  amount: null,
  flags: ['receipt-mismatch'],
};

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
  opening: false,
  openingDueDate: null,
};

/** Finance area 3b: an obligation of an invoice's own terms. */
const INVOICE_OBLIGATION_REF = {
  proformaReference: null,
  proformaNumber: null,
  invoiceReference: 'inv-10800',
  invoiceNumber: '10800',
  obligationId: 'o-9',
  title: 'قسط 1 فاکتور 10800',
  opening: false,
  openingDueDate: null,
};

const SALES_RETURN = {
  reference: 'ret-7811-1',
  number: '7811',
  invoice: { reference: 'inv-10412', number: '10412' },
};

function account(receipts: AppReceipt[], settlements: AppSettlement[] = []): AppCustomerAccount {
  return {
    detailCode: '02/1/002',
    name: 'الکتریک پارس',
    unallocated: 0,
    creditBalance: 0,
    firmOutstanding: 0,
    flags: [],
    version: 0,
    openingCredit: 0,
    receipts,
    obligations: [],
    statement: {
      rows: [],
      firm: NOTHING_OWED,
      forecast: NOTHING_OWED,
      invoicesWithoutTerms: { count: 0, amount: 0 },
    },
    settlements,
    returns: [],
    history: [],
  };
}

const PROFORMA_REF = { reference: '20-1405090801', number: '1405090801' };

describe('the customer account vocabulary', () => {
  it('heads the page by the customer’s name and code, the code alone standing in for no name', () => {
    expect(accountHeading({ name: 'الکتریک پارس', detailCode: '02/1/002' })).toBe(
      'حساب مشتری الکتریک پارس (02/1/002)',
    );
    expect(accountHeading({ name: null, detailCode: '02/5/700' })).toBe(
      'حساب مشتری 02/5/700 (02/5/700)',
    );
  });

  it('joins an account’s flag labels with «، », and says «-» for none', () => {
    expect(accountFlagsText(['unallocated-receipt', 'customer-mismatch'])).toBe(
      'دریافت تخصیص‌نیافته، مغایرت مشتری',
    );
    expect(accountFlagsText([])).toBe('-');
  });

  it('says how every account flag is followed up', () => {
    expect(Object.keys(ACCOUNT_FLAG_FIXES)).toEqual([
      'unallocated-receipt',
      'cheque-mismatch',
      'receipt-mismatch',
      'customer-mismatch',
      'bounced-cheque',
      'bounced-cheque-awaiting',
      'undecided-return',
      'return-mismatch',
      'return-before-start',
    ]);
    expect(ACCOUNT_FLAG_FIXES['bounced-cheque']).toBe(
      'چکی که از آن تسویه شده برگشت خورده است؛ در بخش «دریافت‌ها» آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
    );
    expect(ACCOUNT_FLAG_FIXES['bounced-cheque-awaiting']).toBe(
      'چک برگشتی در انتظار وصول است؛ اگر وصول نمی‌شود آن را به پرداخت‌نشده برگردانید.',
    );
  });

  // Finance area 5 (design §5.2–5.3).
  it('names the two bounced-cheque flags on an account and on a receipt', () => {
    expect(accountFlagsText(['bounced-cheque', 'bounced-cheque-awaiting'])).toBe(
      'چک برگشتی، چک برگشتی در انتظار وصول',
    );
    expect(receiptFlagsText({ ...CHEQUE, flags: ['receipt-mismatch', 'bounced-cheque'] })).toBe(
      'مغایرت دریافت، چک برگشتی',
    );
    expect(receiptFlagsText({ ...CHEQUE, flags: ['bounced-cheque-awaiting'] })).toBe(
      'چک برگشتی در انتظار وصول',
    );
  });

  // Finance area 7.
  it('names the three flags of its returns, and leads the first two to «مرجوعی‌ها»', () => {
    expect(accountFlagsText(['undecided-return', 'return-mismatch', 'return-before-start'])).toBe(
      'مرجوعی تعیین‌تکلیف‌نشده، مغایرت مرجوعی، مرجوعی فاکتور پیش از شروع',
    );
    expect(ACCOUNT_FLAG_FIXES['undecided-return']).toContain('«مرجوعی‌ها»');
    expect(ACCOUNT_FLAG_FIXES['return-mismatch']).toContain('«مرجوعی‌ها»');
  });

  it.each([
    ['in-hand', null, 'نزد صندوق'],
    ['passed-on', null, 'واگذارشده'],
    ['in-collection', null, 'در جریان وصول'],
    ['cashed', null, 'وصول‌شده'],
    ['bounced', '2026-12-23', 'برگشتی ۱۴۰۵/۱۰/۰۲'],
    ['handed-back', '2026-12-23', 'عودت به مشتری ۱۴۰۵/۱۰/۰۲'],
    // Sent out again while the bounce is in force: where it is now, not when it bounced.
    ['passed-on', '2026-12-23', 'واگذارشده'],
  ] as const)('reads a %s cheque bounced on %s as «%s»', (state, bouncedOn, text) => {
    expect(chequeStateText({ cheque: { ...CHEQUE.cheque!, state, bouncedOn } })).toBe(text);
  });

  it('has no cheque state without a split cheque', () => {
    expect(chequeStateText(RECEIPT)).toBe('-');
  });

  it('names the two decisions on a bounced cheque by its label', () => {
    expect(returnToUnpaidTitle('چک 594227')).toBe('برگشت چک 594227 به پرداخت‌نشده');
    expect(awaitCollectionTitle('چک 594227')).toBe('در انتظار وصول چک 594227');
  });

  it('names a receipt Nosa no longer holds in its mismatch flag', () => {
    expect(receiptFlagsText(GONE)).toBe('مغایرت دریافت — در نوسا یافت نشد');
    expect(receiptFlagsText({ ...RECEIPT, flags: ['cheque-mismatch', 'receipt-mismatch'] })).toBe(
      'مغایرت چک، مغایرت دریافت',
    );
    expect(receiptFlagsText(RECEIPT)).toBe('-');
  });

  it('reads a receipt’s kind and description, «-» for nothing', () => {
    expect(receiptKindText(RECEIPT)).toBe('نقد/واریز');
    expect(receiptKindText(CHEQUE)).toBe('چک');
    expect(receiptKindText(GONE)).toBe('-');
    expect(receiptDescriptionText(RECEIPT)).toBe('واریز به ملی 6007');
    expect(receiptDescriptionText(CHEQUE)).toBe('-');
    expect(receiptDescriptionText(GONE)).toBe('rcp-410-1 (در نوسا یافت نشد)');
  });

  describe('receipt labels', () => {
    it('names a split cheque by its number, a line by its voucher, a lost one by its reference', () => {
      const labels = receiptLabels(account([CHEQUE, RECEIPT, GONE]));

      expect(labels.get('chq-530-594227')).toBe('چک 594227');
      expect(labels.get('rcp-520-1')).toBe('دریافت سند 520');
      expect(labels.get('rcp-410-1')).toBe('دریافت rcp-410-1');
    });

    it('numbers the customer’s several lines of one voucher in their order', () => {
      const second = { ...RECEIPT, reference: 'rcp-520-2' };
      const labels = receiptLabels(account([RECEIPT, second]));

      expect(labels.get('rcp-520-1')).toBe('دریافت سند 520 (1)');
      expect(labels.get('rcp-520-2')).toBe('دریافت سند 520 (2)');
    });

    it('takes the server’s own label wherever a settlement names the receipt', () => {
      const settlement: AppSettlement = {
        id: 's-1',
        kind: 'allocation',
        amount: 1,
        at: '',
        by: '',
        receipt: { ...RECEIPT_REF, label: 'دریافت سند 520 (2)' },
        obligation: OBLIGATION_REF,
        salesReturn: null,
      };

      expect(receiptLabels(account([RECEIPT], [settlement])).get('rcp-520-1')).toBe(
        'دریافت سند 520 (2)',
      );
    });
  });

  it('titles the receipt dialogs exactly as their buttons are named', () => {
    expect(allocateTitle('دریافت سند 520')).toBe('تخصیص دریافت سند 520');
    expect(moveToCreditTitle('چک 594227')).toBe('انتقال چک 594227 به اعتبار');
  });

  it('names an obligation’s amount field by its title and pro-forma', () => {
    expect(amountFieldLabel({ ...OBLIGATION_REF, title: 'قسط 1 فاکتور 10347' })).toBe(
      'مبلغ قسط 1 فاکتور 10347 پیش‌فاکتور 1405090801',
    );
  });

  it('writes a pro-forma Nosa no longer holds by its reference', () => {
    expect(proformaNumberText(OBLIGATION_REF)).toBe('1405090801');
    expect(proformaNumberText({ ...OBLIGATION_REF, proformaNumber: null })).toBe(
      '20-1405090801 (در نوسا یافت نشد)',
    );
  });

  // Finance area 3b: no pro-forma stands behind it, and its title already names the invoice.
  it('leaves the pro-forma out of an invoice’s obligation, everywhere it is named', () => {
    const settlement = {
      kind: 'allocation',
      receipt: RECEIPT_REF,
      obligation: INVOICE_OBLIGATION_REF,
      salesReturn: null,
    } as const;

    expect(proformaNumberText(INVOICE_OBLIGATION_REF)).toBe('-');
    expect(amountFieldLabel(INVOICE_OBLIGATION_REF)).toBe('مبلغ قسط 1 فاکتور 10800');
    expect(settlementText(settlement)).toBe('تخصیص دریافت سند 520 به قسط 1 فاکتور 10800');
    expect(undoSettlementTitle(settlement)).toBe(
      'برگشت تخصیص دریافت سند 520 به قسط 1 فاکتور 10800',
    );
    expect(settlementText({ ...settlement, kind: 'credit-spend', receipt: null })).toBe(
      'خرج اعتبار برای قسط 1 فاکتور 10800',
    );
    expect(
      historyEntryText({
        action: 'allocate',
        by: 'فرهادی',
        at: '',
        reason: null,
        amount: 5000000,
        receipt: RECEIPT_REF,
        obligation: INVOICE_OBLIGATION_REF,
        salesReturn: null,
        proforma: null,
      }),
    ).toBe('تخصیص دریافت سند 520 به قسط 1 فاکتور 10800: ۵٬۰۰۰٬۰۰۰');
  });

  it('says a customer mismatch may be an invoice’s as well as a pro-forma’s', () => {
    expect(ACCOUNT_FLAG_FIXES['customer-mismatch']).toBe(
      'پیش‌فاکتور یا فاکتوری که از این حساب تسویه شده اکنون در نوسا به مشتری دیگری تعلق دارد؛ تسویه‌های آن را برگردانید.',
    );
  });

  describe('settlements', () => {
    const base = { id: 's', amount: 1, at: '', by: '', salesReturn: null };

    it.each([
      [
        { ...base, kind: 'allocation', receipt: RECEIPT_REF, obligation: OBLIGATION_REF },
        'تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801',
      ],
      [
        { ...base, kind: 'credit-move', receipt: RECEIPT_REF, obligation: null },
        'انتقال دریافت سند 520 به اعتبار',
      ],
      [
        { ...base, kind: 'credit-spend', receipt: null, obligation: OBLIGATION_REF },
        'خرج اعتبار برای پیش‌پرداخت پیش‌فاکتور 1405090801',
      ],
    ] as const)('reads %o as «%s», its undo «برگشت …»', (settlement, text) => {
      expect(settlementText(settlement)).toBe(text);
      expect(undoSettlementTitle(settlement)).toBe(`برگشت ${text}`);
    });
  });

  // Finance area 7: a return's decision settles an obligation, or gives credit.
  it('names a return’s two settlements by the return', () => {
    expect(
      settlementText({
        kind: 'return',
        receipt: null,
        obligation: OBLIGATION_REF,
        salesReturn: SALES_RETURN,
      }),
    ).toBe('کسر مرجوعی 7811 از پیش‌پرداخت پیش‌فاکتور 1405090801');
    expect(
      settlementText({
        kind: 'return-credit',
        receipt: null,
        obligation: null,
        salesReturn: { ...SALES_RETURN, number: null },
      }),
    ).toBe('اعتبار مرجوعی ret-7811-1');
  });

  // Finance area 7b: a pro-forma's close.
  it('names a release by the prepayment it released', () => {
    expect(
      settlementText({
        kind: 'release',
        receipt: null,
        obligation: OBLIGATION_REF,
        salesReturn: null,
      }),
    ).toBe('آزادسازی پیش‌پرداخت پیش‌فاکتور 1405090801');
  });

  describe('history', () => {
    const entry = (
      action: AppAccountEntry['action'],
      fields: Partial<AppAccountEntry> = {},
    ): AppAccountEntry => ({
      action,
      by: 'فرهادی',
      at: '',
      reason: null,
      amount: 13000000,
      receipt: RECEIPT_REF,
      obligation: OBLIGATION_REF,
      salesReturn: null,
      proforma: null,
      ...fields,
    });

    it.each([
      ['allocate', {}, 'تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801: ۱۳٬۰۰۰٬۰۰۰'],
      [
        'undo-allocation',
        {},
        'برگشت تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور 1405090801: ۱۳٬۰۰۰٬۰۰۰',
      ],
      ['move-to-credit', { obligation: null }, 'انتقال دریافت سند 520 به اعتبار: ۱۳٬۰۰۰٬۰۰۰'],
      [
        'undo-credit-move',
        { obligation: null },
        'برگشت انتقال دریافت سند 520 به اعتبار: ۱۳٬۰۰۰٬۰۰۰',
      ],
      [
        'spend-credit',
        { receipt: null },
        'خرج اعتبار برای پیش‌پرداخت پیش‌فاکتور 1405090801: ۱۳٬۰۰۰٬۰۰۰',
      ],
      [
        'undo-credit-spend',
        { receipt: null },
        'برگشت خرج اعتبار برای پیش‌پرداخت پیش‌فاکتور 1405090801: ۱۳٬۰۰۰٬۰۰۰',
      ],
      [
        'set-opening-credit',
        { amount: 25000000, receipt: null, obligation: null },
        'ثبت اعتبار اولیه: ۲۵٬۰۰۰٬۰۰۰',
      ],
      [
        'return-cheque',
        { amount: null, obligation: null, receipt: { ...RECEIPT_REF, label: 'چک 594227' } },
        'برگشت چک به پرداخت‌نشده: چک 594227',
      ],
      [
        'await-cheque',
        { amount: null, obligation: null, receipt: { ...RECEIPT_REF, label: 'چک 594227' } },
        'در انتظار وصول: چک 594227',
      ],
      [
        'decide-return',
        { amount: 20000000, obligation: null, receipt: null, salesReturn: SALES_RETURN },
        'تعیین تکلیف مرجوعی 7811 فاکتور 10412',
      ],
      [
        'undo-return',
        { amount: 20000000, obligation: null, receipt: null, salesReturn: SALES_RETURN },
        'برگشت تصمیم مرجوعی 7811 فاکتور 10412',
      ],
      // Finance area 7b: what an ending gave as credit in all, then what it released of each term.
      [
        'free-proforma',
        { amount: 14000000, obligation: null, receipt: null, proforma: PROFORMA_REF },
        'آزادسازی دریافتی‌های پیش‌فاکتور 1405090801: ۱۴٬۰۰۰٬۰۰۰',
      ],
      [
        'free-proforma',
        { amount: 24000000, receipt: null, proforma: PROFORMA_REF },
        'آزادسازی پیش‌پرداخت پیش‌فاکتور 1405090801: ۲۴٬۰۰۰٬۰۰۰',
      ],
      [
        'undo-release',
        { amount: 24000000, receipt: null, proforma: PROFORMA_REF },
        'برگشت آزادسازی پیش‌پرداخت پیش‌فاکتور 1405090801: ۲۴٬۰۰۰٬۰۰۰',
      ],
      [
        'free-proforma',
        {
          amount: 14000000,
          obligation: null,
          receipt: null,
          proforma: { ...PROFORMA_REF, number: null },
        },
        'آزادسازی دریافتی‌های پیش‌فاکتور 20-1405090801: ۱۴٬۰۰۰٬۰۰۰',
      ],
    ] as const)('words a %s entry', (action, fields, text) => {
      expect(historyEntryText(entry(action, fields))).toBe(text);
    });
  });

  it('says where a pro-forma’s settlement came from: the receipt and its description, or credit', () => {
    const allocation: AppObligationSettlement = {
      id: 's1',
      kind: 'allocation',
      amount: 13000000,
      accountDetailCode: '02/1/002',
      receipt: RECEIPT_REF,
      returnNumber: null,
    };

    expect(obligationSourceText(allocation)).toBe('دریافت سند 520 (واریز به ملی 6007)');
    expect(
      obligationSourceText({
        ...allocation,
        receipt: { ...RECEIPT_REF, label: 'چک 594227', description: null },
      }),
    ).toBe('چک 594227');
    expect(obligationSourceText({ ...allocation, kind: 'credit-spend', receipt: null })).toBe(
      'اعتبار حساب مشتری',
    );
    const ofReturn = { ...allocation, kind: 'return', receipt: null } as const;
    expect(obligationSourceText({ ...ofReturn, returnNumber: '7811' })).toBe('مرجوعی 7811');
    expect(obligationSourceText(ofReturn)).toBe('مرجوعی (در نوسا یافت نشد)');
  });

  // Issue 193: a debt from before finance's start date, behind no pro-forma and no invoice.
  describe('an opening obligation', () => {
    const OPENING = {
      proformaReference: null,
      proformaNumber: null,
      invoiceReference: null,
      invoiceNumber: null,
      obligationId: 'oo-1',
      title: 'تعهد اولیه',
      opening: true,
      openingDueDate: '2027-01-05',
    };
    const NAME = 'تعهد اولیه حساب قبلی سررسید ۱۴۰۵/۱۰/۱۵';

    it('reads «حساب قبلی» where a pro-forma number shows, and «—» for its methods', () => {
      expect(proformaNumberText(OPENING)).toBe('حساب قبلی');
      expect(obligationMethodsText([])).toBe('—');
      expect(obligationMethodsText(['cash'])).toBe('نقد/واریز');
    });

    it('is named with its due date, in its amount field and its settlements', () => {
      expect(amountFieldLabel(OPENING)).toBe(`مبلغ ${NAME}`);
      expect(
        settlementText({
          kind: 'credit-spend',
          receipt: null,
          obligation: OPENING,
          salesReturn: null,
        }),
      ).toBe(`خرج اعتبار برای ${NAME}`);
    });

    it.each([
      ['record-opening-obligation', 'ثبت تعهد اولیه سررسید ۱۴۰۵/۱۰/۱۵: ۴٬۰۰۰٬۰۰۰'],
      ['undo-opening-obligation', 'برگشت تعهد اولیه سررسید ۱۴۰۵/۱۰/۱۵: ۴٬۰۰۰٬۰۰۰'],
    ] as const)('words the history of «%s» by its due date', (action, text) => {
      expect(
        historyEntryText({
          action,
          by: 'یاشار',
          at: '2026-12-28T09:30:00.000Z',
          reason: 'بابت حساب قبلی',
          amount: 4000000,
          receipt: null,
          obligation: OPENING,
          salesReturn: null,
          proforma: null,
        }),
      ).toBe(text);
    });
  });

  describe('parseRialAmount', () => {
    it.each([
      ['13000000', 13000000],
      ['13,000,000', 13000000],
      ['۱۳٬۰۰۰٬۰۰۰', 13000000],
      [' 7000000 ', 7000000],
      ['0', 0],
    ])('reads «%s» as %d', (text, amount) => {
      expect(parseRialAmount(text)).toBe(amount);
    });

    it('reads blank as nothing typed, anything but whole digits as not an amount', () => {
      expect(parseRialAmount('  ')).toBeNull();
      expect(Number.isNaN(parseRialAmount('12.5'))).toBe(true);
      expect(Number.isNaN(parseRialAmount('-5'))).toBe(true);
      expect(Number.isNaN(parseRialAmount('دوازده'))).toBe(true);
    });
  });
});
