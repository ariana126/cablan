import { describe, expect, it } from 'vitest';

import {
  conversionTitle,
  INVOICE_STATUS_LABELS,
  invoiceName,
  invoiceNumberText,
  undoTitle,
} from './invoice-labels';

const KNOWN = { reference: 'inv-10347', number: '10347' };
const GONE = { reference: 'inv-10301', number: null };

describe('the invoice vocabulary', () => {
  it('names the two conversion states as the contract pins them', () => {
    expect(INVOICE_STATUS_LABELS).toEqual({
      converted: 'تبدیل‌شده',
      'not-converted': 'تبدیل‌نشده',
    });
  });

  it('writes an invoice by its number, or by its reference once Nosa no longer has it', () => {
    expect(invoiceNumberText(KNOWN)).toBe('10347');
    expect(invoiceNumberText(GONE)).toBe('inv-10301 (در نوسا یافت نشد)');
  });

  it('writes no invoice as «-»', () => {
    expect(invoiceNumberText(null)).toBe('-');
  });

  it('names an invoice in a title by its number, else its reference', () => {
    expect(invoiceName(KNOWN)).toBe('10347');
    expect(invoiceName(GONE)).toBe('inv-10301');
  });

  it('titles the two dialogs — and names their buttons — by the invoice', () => {
    expect(conversionTitle(KNOWN)).toBe('تبدیل فاکتور 10347 به تعهد قطعی');
    expect(undoTitle(KNOWN)).toBe('برگشت تبدیل فاکتور 10347');
  });
});
