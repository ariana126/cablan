import { describe, expect, it } from 'vitest';

import {
  invoiceFlagFix,
  invoicesSummary,
  invoiceTermAmountText,
  invoiceTermDueText,
  matchesInvoice,
  openProformasWarning,
  salesInvoiceTitle,
} from './sales-invoice-labels';
import { INVOICE_WITH_TERMS, INVOICE_WITHOUT_TERMS } from './testing/invoice-detail';

describe('the words of an invoice without a pro-forma', () => {
  it('names an invoice by its number, or by its reference once Nosa no longer holds it', () => {
    expect(salesInvoiceTitle(INVOICE_WITHOUT_TERMS)).toBe('فاکتور 10800');
    expect(salesInvoiceTitle({ ...INVOICE_WITHOUT_TERMS, number: null })).toBe('فاکتور inv-10800');
  });

  it('counts and sums only the invoices without terms', () => {
    expect(
      invoicesSummary([
        INVOICE_WITHOUT_TERMS,
        INVOICE_WITH_TERMS,
        { ...INVOICE_WITHOUT_TERMS, amount: 10000000 },
      ]),
    ).toBe('۲ فاکتور بدون شرایط تسویه، به مبلغ ۶۰٬۰۰۰٬۰۰۰ ریال');
  });

  it.each([
    ['10800', true],
    ['۱۰۸۰۰', true],
    ['پناهنده', true],
    ['02/5/700', true],
    ['۰۲/۵', true],
    ['50000000', false],
  ])('finds an invoice by number, name or detail code («%s»: %s)', (query, found) => {
    expect(matchesInvoice(INVOICE_WITHOUT_TERMS, query)).toBe(found);
  });

  it('finds an invoice Nosa no longer holds by its reference', () => {
    const gone = { ...INVOICE_WITH_TERMS, number: null, customer: null };
    expect(matchesInvoice(gone, 'inv-10800')).toBe(true);
    expect(matchesInvoice(gone, 'پناهنده')).toBe(false);
  });

  it('writes a term’s amount by its kind, and when it falls due', () => {
    const [percentage, remainder] = INVOICE_WITH_TERMS.terms!;
    expect(invoiceTermAmountText(percentage)).toBe('۴۰ درصد');
    expect(invoiceTermAmountText(remainder)).toBe('الباقی');
    expect(invoiceTermAmountText({ ...percentage, amountKind: 'fixed', amount: 5000000 })).toBe(
      '۵٬۰۰۰٬۰۰۰',
    );
    expect(invoiceTermDueText(percentage)).toBe('۰ روز پس از فاکتور');
    expect(invoiceTermDueText(remainder)).toBe('۱۴۰۵/۱۲/۰۳');
  });

  it('warns of every pro-forma not fully invoiced yet, with the part not invoiced', () => {
    expect(
      openProformasWarning([
        { proformaReference: 'k-1', proformaNumber: '1405090201', amount: 12117600000 },
        { proformaReference: 'k-2', proformaNumber: '1405090801', amount: 80000000 },
      ]),
    ).toBe(
      'این مشتری پیش‌فاکتوری دارد که هنوز کامل فاکتور نشده است: 1405090201 (۱۲٬۱۱۷٬۶۰۰٬۰۰۰ ریال)، 1405090801 (۸۰٬۰۰۰٬۰۰۰ ریال). اگر این فاکتور بابت آن است، ابتدا ارتباط آن‌ها را در نوسا درست کنید تا فروش دو بار حساب نشود.',
    );
  });

  it('says a mismatch is fixed by saving the terms again, or only by removing them', () => {
    const again =
      'شرایط تسویه با فاکتور نوسا نمی‌خواند؛ آن را با مبلغ و تاریخ تازه دوباره ثبت کنید یا حذف کنید.';
    const removeOnly =
      'این فاکتور دیگر در نوسا بخشی بدون پیش‌فاکتور ندارد یا در آن یافت نمی‌شود؛ شرایط تسویه آن را حذف کنید.';

    expect(invoiceFlagFix('invoice-mismatch', INVOICE_WITH_TERMS)).toBe(again);
    expect(invoiceFlagFix('invoice-mismatch', { inNosa: false, amount: null })).toBe(removeOnly);
    expect(invoiceFlagFix('invoice-mismatch', { inNosa: true, amount: 0 })).toBe(removeOnly);
  });
});
