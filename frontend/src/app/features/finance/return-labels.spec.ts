import { describe, expect, it } from 'vitest';

import {
  decideReturnTitle,
  RETURN_BLOCK_REASONS,
  RETURN_STATUS_LABELS,
  returnFlagsText,
  returnNumberText,
  returnSummaryText,
  undoReturnTitle,
} from './return-labels';
import {
  BEFORE_START_RETURN,
  DECIDED_RETURN,
  LOST_RETURN,
  UNDECIDED_RETURN,
} from './testing/return-part';

describe('the words of a sales return', () => {
  it('names its two writes by its number and its invoice’s', () => {
    expect(decideReturnTitle(UNDECIDED_RETURN)).toBe('تعیین تکلیف مرجوعی 7811 فاکتور 10412');
    expect(undoReturnTitle(DECIDED_RETURN)).toBe('برگشت تصمیم مرجوعی 7790 فاکتور 10800');
  });

  it('falls back to the references Nosa no longer gives a number for, «-» for no invoice', () => {
    expect(
      undoReturnTitle({
        ...LOST_RETURN,
        invoice: { reference: 'inv-10412', number: null },
      }),
    ).toBe('برگشت تصمیم مرجوعی ret-7700-1 فاکتور inv-10412');
    expect(decideReturnTitle(BEFORE_START_RETURN)).toBe('تعیین تکلیف مرجوعی 7600 فاکتور -');
  });

  it('writes its number, or its reference once Nosa has lost it', () => {
    expect(returnNumberText(UNDECIDED_RETURN)).toBe('7811');
    expect(returnNumberText(LOST_RETURN)).toBe('ret-7700-1 (در نوسا یافت نشد)');
  });

  it('sums it up for its invoice, without an amount Nosa no longer gives', () => {
    expect(returnSummaryText(UNDECIDED_RETURN)).toBe('مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال)');
    expect(returnSummaryText(LOST_RETURN)).toBe('مرجوعی: ret-7700-1 (در نوسا یافت نشد)');
  });

  it('writes its flags, a decided one Nosa has lost saying so, «-» for none', () => {
    expect(returnFlagsText(UNDECIDED_RETURN)).toBe('مرجوعی تعیین‌تکلیف‌نشده');
    expect(returnFlagsText({ ...DECIDED_RETURN, flags: ['return-mismatch'] })).toBe(
      'مغایرت مرجوعی',
    );
    expect(returnFlagsText(LOST_RETURN)).toBe('مغایرت مرجوعی — در نوسا یافت نشد');
    expect(returnFlagsText(BEFORE_START_RETURN)).toBe('مرجوعی فاکتور پیش از شروع');
    expect(returnFlagsText(DECIDED_RETURN)).toBe('-');
  });

  it('names each status, and says why a return can’t be decided yet', () => {
    expect(RETURN_STATUS_LABELS).toEqual({
      undecided: 'تعیین‌تکلیف‌نشده',
      decided: 'تعیین‌شده',
      'before-start': 'مرجوعی فاکتور پیش از شروع',
    });
    expect(RETURN_BLOCK_REASONS).toEqual({
      'invoice-not-converted': 'ابتدا فاکتور را تبدیل کنید.',
      'invoice-without-terms': 'ابتدا شرایط تسویه فاکتور را ثبت کنید.',
      'bounced-cheque': 'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.',
      'no-detail-code': 'ابتدا کد تفصیلی مشتری را در نوسا تعریف کنید.',
      'customer-mismatch':
        'این مرجوعی، فاکتور آن یا تسویه‌هایش به حساب مشتری دیگری تعلق دارد؛ ابتدا مغایرت مشتری را برطرف کنید.',
    });
  });
});
