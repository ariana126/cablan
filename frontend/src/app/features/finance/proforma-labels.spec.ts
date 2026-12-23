import { describe, expect, it } from 'vitest';

import {
  admitsStatus,
  FLAG_FIXES,
  FLAG_LABELS,
  HISTORY_LABELS,
  historyEntryLabel,
  MOVE_LABELS,
  MOVE_TITLES,
  STATUS_FILTER_CHOICES,
  STATUS_LABELS,
} from './proforma-labels';

/** A history entry about nothing but the pro-forma itself. */
const NOTHING_NAMED = { invoice: null, salesReturn: null, linkedProforma: null };

describe('the pro-forma vocabulary', () => {
  it('names each status in the reader’s words', () => {
    expect(STATUS_LABELS).toEqual({
      awaiting: 'در انتظار تأیید',
      approved: 'تأییدشده',
      void: 'باطل',
      closed: 'مختومه',
    });
  });

  it('names each flag as design §5.2 does', () => {
    expect(FLAG_LABELS).toEqual({
      'expires-soon': 'نزدیک به پایان اعتبار',
      expired: 'منقضی',
      'no-validity-date': 'اطلاعات ناقص: تاریخ اعتبار ثبت نشده',
      'no-detail-code': 'مشتری بدون کد تفصیلی',
      'incomplete-terms': 'شرایط تسویه ناقص',
      'obligations-mismatch': 'مغایرت مبلغ با تعهدات',
      'invoice-to-convert': 'فاکتور تبدیل‌نشده',
      'invoice-mismatch': 'مغایرت فاکتور',
      'customer-mismatch': 'مغایرت مشتری',
      'bounced-cheque': 'چک برگشتی',
      'bounced-cheque-awaiting': 'چک برگشتی در انتظار وصول',
      'undecided-return': 'مرجوعی تعیین‌تکلیف‌نشده',
      'return-mismatch': 'مغایرت مرجوعی',
    });
  });

  it('says how a bounced cheque is followed up — on the customer’s account', () => {
    for (const flag of ['bounced-cheque', 'bounced-cheque-awaiting'] as const) {
      expect(FLAG_FIXES[flag]).toContain('«حساب مشتری»');
      expect(FLAG_FIXES[flag]).toContain('به پرداخت‌نشده برگردانید');
    }
  });

  it('says how a customer mismatch is fixed — its settlements undone on the other account', () => {
    expect(FLAG_FIXES['customer-mismatch']).toContain('برگردانید');
    expect(FLAG_FIXES['customer-mismatch']).toContain('«حساب‌های مشتریان»');
  });

  it('says how the two invoice flags are fixed — in «فاکتورها», on this page', () => {
    expect(FLAG_FIXES['invoice-to-convert']).toContain('«فاکتورها»');
    expect(FLAG_FIXES['invoice-mismatch']).toContain('برگردانید');
  });

  it('says how the two settlement flags are fixed — in Cablan, not in Nosa', () => {
    expect(FLAG_FIXES['incomplete-terms']).toBe('شرایط تسویه را کامل کنید.');
    expect(FLAG_FIXES['obligations-mismatch']).toBe('شرایط تسویه را با مبلغ تازه دوباره ثبت کنید.');
  });

  it('names every entry of the history, the four settlement saves included', () => {
    expect(HISTORY_LABELS).toEqual({
      approve: 'تأیید',
      'step-back': 'برگشت به در انتظار تأیید',
      void: 'ابطال',
      close: 'مختومه کردن',
      reopen: 'بازگشایی',
      'register-terms': 'ثبت شرایط تسویه',
      'change-terms': 'تغییر شرایط تسویه',
      'register-deliveries': 'ثبت برنامه تحویل',
      'change-deliveries': 'تغییر برنامه تحویل',
      'convert-invoice': 'تبدیل فاکتور',
      'undo-conversion': 'برگشت تبدیل فاکتور',
      'link-replacement': 'ثبت جایگزینی',
      'link-add-on': 'ثبت الحاقیه',
      'remove-link': 'حذف پیوند',
    });
  });

  it.each([
    ['convert-invoice', { reference: 'inv-10347', number: '10347' }, 'تبدیل فاکتور 10347'],
    ['undo-conversion', { reference: 'inv-10347', number: '10347' }, 'برگشت تبدیل فاکتور 10347'],
    ['undo-conversion', { reference: 'inv-10301', number: null }, 'برگشت تبدیل فاکتور inv-10301'],
  ] as const)(
    'names a %s entry with its invoice’s number, else its reference',
    (move, invoice, shown) => {
      expect(historyEntryLabel({ move, invoice, salesReturn: null, linkedProforma: null })).toBe(
        shown,
      );
    },
  );

  it('names every other entry by its kind alone', () => {
    expect(historyEntryLabel({ ...NOTHING_NAMED, move: 'change-terms' })).toBe('تغییر شرایط تسویه');
  });

  // Finance area 7b: on both pro-formas, each naming the other.
  it.each([
    ['link-replacement', '1405090801', 'ثبت جایگزینی پیش‌فاکتور 1405090801'],
    ['link-add-on', '1405090801', 'ثبت الحاقیه پیش‌فاکتور 1405090801'],
    ['remove-link', null, 'حذف پیوند پیش‌فاکتور r0'],
    ['void', '1405100501', 'ابطال با جایگزینی پیش‌فاکتور 1405100501'],
    ['close', null, 'مختومه کردن با جایگزینی پیش‌فاکتور r0'],
  ] as const)('names a %s entry by the other pro-forma', (move, number, shown) => {
    const linkedProforma = { reference: 'r0', number };
    expect(historyEntryLabel({ ...NOTHING_NAMED, move, linkedProforma })).toBe(shown);
  });

  it('names a void nothing replaced by its move alone', () => {
    expect(historyEntryLabel({ ...NOTHING_NAMED, move: 'void' })).toBe('ابطال');
  });

  // Finance area 7: only a decision that put goods back into forecast, and its undo.
  it.each([
    ['decide-return', 'تعیین تکلیف مرجوعی 7811 فاکتور 10412'],
    ['undo-return', 'برگشت تصمیم مرجوعی 7811 فاکتور 10412'],
  ] as const)('names a %s entry by the return and its invoice', (move, shown) => {
    const invoice = { reference: 'inv-10412', number: '10412' };
    const salesReturn = { reference: 'ret-7811-1', number: '7811', invoice };
    expect(historyEntryLabel({ ...NOTHING_NAMED, move, salesReturn })).toBe(shown);
  });

  it('sends what is to be done about a return to the customer’s account', () => {
    expect(FLAG_FIXES['undecided-return']).toContain('«حساب مشتری»');
    expect(FLAG_FIXES['return-mismatch']).toContain('«حساب مشتری»');
  });

  it('says how each flag is fixed in Nosa', () => {
    expect(FLAG_FIXES['no-validity-date']).toBe('پیش‌فاکتور جدید با تاریخ اعتبار در نوسا صادر شود');
    expect(FLAG_FIXES.expired).toContain('پیش‌فاکتور جدید');
    expect(FLAG_FIXES['expires-soon']).toContain('پیش‌فاکتور جدید');
    expect(FLAG_FIXES['no-detail-code']).toContain('حساب تفصیلی');
  });

  it('labels each move’s button as the contract pins it', () => {
    expect(MOVE_LABELS).toEqual({
      approve: 'تأیید',
      'step-back': 'برگشت به در انتظار تأیید',
      void: 'ابطال',
      close: 'مختومه کردن',
      reopen: 'بازگشایی',
    });
  });

  it('titles each move’s dialog by the move', () => {
    expect(MOVE_TITLES).toEqual({
      approve: 'تأیید پیش‌فاکتور',
      'step-back': 'برگشت پیش‌فاکتور به در انتظار تأیید',
      void: 'ابطال پیش‌فاکتور',
      close: 'مختومه کردن پیش‌فاکتور',
      reopen: 'بازگشایی پیش‌فاکتور',
    });
  });

  it('offers the status filter’s choices in order, «باز» first', () => {
    expect(STATUS_FILTER_CHOICES.map((choice) => choice.label)).toEqual([
      'باز',
      'همه',
      'در انتظار تأیید',
      'تأییدشده',
      'باطل',
      'مختومه',
    ]);
  });

  it.each([
    ['open', ['awaiting', 'approved']],
    ['all', ['awaiting', 'approved', 'void', 'closed']],
    ['awaiting', ['awaiting']],
    ['approved', ['approved']],
    ['void', ['void']],
    ['closed', ['closed']],
  ] as const)('lets the «%s» choice through exactly its statuses', (choice, admitted) => {
    const statuses = ['awaiting', 'approved', 'void', 'closed'] as const;
    expect(statuses.filter((status) => admitsStatus(choice, status))).toEqual(admitted);
  });
});
