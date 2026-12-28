import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  accountRefusal,
  conversionRefusal,
  invoiceTermsRefusal,
  isAccountChanged,
  isConversionStale,
  isInvoiceStale,
  isProformaChanged,
  isProformaStatusChanged,
  isProformaMoveStale,
  isReceiptDecisionStale,
  isReturnStale,
  linkRefusal,
  linkStaleness,
  proformaMoveRefusal,
  settlementRefusal,
} from './server-errors';

const problem = (type: string, status: number) =>
  new HttpErrorResponse({
    status,
    error: { type: `https://my-api-doc.dev/problems/${type}`, title: type, status },
  });

describe('proformaMoveRefusal', () => {
  it.each([
    [
      'proforma-status-changed',
      409,
      'وضعیت این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
    ],
    ['proforma-move-not-allowed', 409, 'این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.'],
    ['approval-date-in-future', 400, 'تاریخ تأیید نمی تواند بعد از امروز باشد.'],
    ['approval-date-before-proforma', 400, 'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.'],
    [
      'proforma-expired',
      409,
      'اعتبار این پیش‌فاکتور به پایان رسیده است؛ پیش‌فاکتور جدیدی با تاریخ اعتبار جدید در نوسا صادر کنید.',
    ],
    ['proforma-not-found', 404, 'این پیش‌فاکتور دیگر در پیش‌فاکتورهای فروش نوسا نیست.'],
    ['sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.'],
  ])('words %s in Persian, for the dialog’s alert', (type, status, message) => {
    expect(proformaMoveRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  it('puts a missing reason on the reason field', () => {
    expect(proformaMoveRefusal(problem('proforma-move-reason-required', 400))).toEqual({
      message: 'دلیل را بنویسید.',
      onReason: true,
    });
  });

  it('says access is denied for a 403, which carries no type', () => {
    expect(proformaMoveRefusal(new HttpErrorResponse({ status: 403, error: null })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
  });

  it('says the server could not be reached when nothing answered', () => {
    expect(proformaMoveRefusal(new HttpErrorResponse({ status: 0 })).message).toBe(
      'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.',
    );
  });

  it('falls back to a general failure for anything else, never echoing the API', () => {
    const refusal = proformaMoveRefusal(
      new HttpErrorResponse({
        status: 500,
        error: { type: 'about:blank', status: 500, detail: 'boom' },
      }),
    );
    expect(refusal.message).toBe('تغییر وضعیت ثبت نشد. دوباره تلاش کنید.');
  });
});

describe('isProformaStatusChanged', () => {
  it('tells a move someone else overtook from every other refusal', () => {
    expect(isProformaStatusChanged(problem('proforma-status-changed', 409))).toBe(true);
    expect(isProformaStatusChanged(problem('proforma-move-not-allowed', 409))).toBe(false);
    expect(isProformaStatusChanged(new Error('x'))).toBe(false);
  });
});

describe('settlementRefusal', () => {
  it.each([
    [
      'proforma-changed',
      409,
      'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
    ],
    [
      'settlement-not-editable',
      409,
      'شرایط تسویه و برنامه تحویل پیش‌فاکتور باطل یا مختومه تغییر نمی کند؛ ابتدا آن را بازگشایی کنید.',
    ],
    ['settlement-terms-multiple-remainders', 400, 'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.'],
    [
      'settlement-prepayment-due-basis',
      400,
      'سررسید پیش‌پرداخت باید تاریخی ثابت یا چند روز پس از تأیید باشد.',
    ],
    [
      'settlement-due-date-before-proforma',
      400,
      'تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
    ],
    [
      'settlement-terms-exceed-final-amount',
      400,
      'مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.',
    ],
    [
      'settlement-remainder-zero',
      400,
      'الباقی صفر می شود؛ ردیف الباقی را بردارید یا مبالغ دیگر را کم کنید.',
    ],
    ['delivery-date-before-proforma', 400, 'تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.'],
  ])('words %s in Persian, for the dialog’s alert', (type, status, message) => {
    expect(settlementRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  it('puts a missing reason on the «دلیل» field', () => {
    expect(settlementRefusal(problem('proforma-move-reason-required', 400))).toEqual({
      message: 'دلیل را بنویسید.',
      onReason: true,
    });
  });

  it('names the delivery and the terms using it when a removed delivery is in use', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        type: 'https://my-api-doc.dev/problems/delivery-in-use',
        status: 409,
        terms: ['قسط 1', 'قسط 2'],
      },
    });

    expect(settlementRefusal(error, () => 2).message).toBe(
      'تحویل 2 در «قسط 1»، «قسط 2» استفاده شده است و حذف نمی شود.',
    );
  });

  it('names the delivery a term follows that the schedule lacks', () => {
    expect(settlementRefusal(problem('settlement-delivery-not-found', 400), () => 3).message).toBe(
      'تحویل 3 در برنامه تحویل این پیش‌فاکتور نیست.',
    );
  });

  it('still says what is wrong when it cannot tell which delivery', () => {
    expect(settlementRefusal(problem('settlement-delivery-not-found', 400)).message).toBe(
      'تحویلی که شرایط تسویه به آن وابسته است در برنامه تحویل این پیش‌فاکتور نیست.',
    );
  });

  it('says access is denied on a 403, and the server could not be reached on a status 0', () => {
    expect(settlementRefusal(new HttpErrorResponse({ status: 403 })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
    expect(settlementRefusal(new HttpErrorResponse({ status: 0 })).message).toBe(
      'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.',
    );
  });

  it('tells a stale version apart, so the page reads the pro-forma again', () => {
    expect(isProformaChanged(problem('proforma-changed', 409))).toBe(true);
    expect(isProformaChanged(problem('settlement-not-editable', 409))).toBe(false);
  });
});

describe('area 3’s refusals of the area 1–2 writes', () => {
  it('says a pro-forma with converted invoices is neither voided nor stepped back', () => {
    expect(proformaMoveRefusal(problem('proforma-has-converted-invoices', 409)).message).toBe(
      'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
    );
  });

  it('says its terms are locked while an invoice is converted', () => {
    expect(settlementRefusal(problem('settlement-terms-locked-by-conversion', 409)).message).toBe(
      'شرایط تسویه پیش‌فاکتوری که فاکتور تبدیل‌شده دارد تغییر نمی کند؛ ابتدا تبدیل‌ها را برگردانید.',
    );
  });
});

describe('conversionRefusal', () => {
  it.each([
    ['proforma-invoice-not-found', 404, 'این فاکتور در نوسا از روی این پیش‌فاکتور صادر نشده است.'],
    [
      'proforma-changed',
      409,
      'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
    ],
    [
      'invoice-amount-changed',
      409,
      'مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.',
    ],
    // Finance area 3b.
    [
      'invoice-has-own-terms',
      409,
      'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.',
    ],
    ['proforma-not-approved', 409, 'این پیش‌فاکتور تأییدشده نیست.'],
    [
      'settlement-terms-incomplete',
      409,
      'شرایط تسویه این پیش‌فاکتور کامل نیست؛ ابتدا آن را کامل کنید.',
    ],
    [
      'obligations-mismatch',
      409,
      'مبلغ نهایی این پیش‌فاکتور در نوسا با تعهدات آن نمی خواند؛ ابتدا شرایط تسویه را دوباره ثبت کنید.',
    ],
    ['invoice-already-converted', 409, 'این فاکتور قبلاً برای این پیش‌فاکتور تبدیل شده است.'],
    ['invoice-amount-zero', 409, 'مبلغ این فاکتور برای این پیش‌فاکتور صفر است.'],
    ['conversion-firm-amount-zero', 400, 'مبلغ هر تعهد قطعی باید بیشتر از صفر باشد.'],
    [
      'settlement-due-date-before-proforma',
      400,
      'تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
    ],
    ['conversion-firm-total-mismatch', 400, 'جمع تعهدات قطعی باید با مبلغ قابل تبدیل برابر باشد.'],
    ['conversion-forecast-below-zero', 400, 'هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.'],
    [
      'conversion-shrink-total-mismatch',
      400,
      'جمع کاهش پیش‌بینی ها باید با مبلغ قابل تبدیل برابر باشد.',
    ],
    ['invoice-conversion-not-found', 404, 'این فاکتور برای این پیش‌فاکتور تبدیل نشده است.'],
    ['proforma-not-found', 404, 'این پیش‌فاکتور دیگر در پیش‌فاکتورهای فروش نوسا نیست.'],
    ['sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.'],
  ])('words %s in Persian, for the dialog’s alert', (type, status, message) => {
    expect(conversionRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  it('puts a missing reason on the «دلیل» field', () => {
    expect(conversionRefusal(problem('proforma-move-reason-required', 400))).toEqual({
      message: 'دلیل را بنویسید.',
      onReason: true,
    });
  });

  it('says access is denied on a 403, and the server could not be reached on a status 0', () => {
    expect(conversionRefusal(new HttpErrorResponse({ status: 403 })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
    expect(conversionRefusal(new HttpErrorResponse({ status: 0 })).message).toContain(
      'برقراری ارتباط',
    );
  });

  it('falls back to a general failure, never echoing the API', () => {
    expect(conversionRefusal(problem('something-new', 409)).message).toBe(
      'تغییرات ثبت نشد. دوباره تلاش کنید.',
    );
  });

  it('tells a stale version or invoice amount apart, so the page and proposal are read again', () => {
    expect(isConversionStale(problem('proforma-changed', 409))).toBe(true);
    expect(isConversionStale(problem('invoice-amount-changed', 409))).toBe(true);
    expect(isConversionStale(problem('invoice-already-converted', 409))).toBe(false);
  });
});

describe('area 4’s refusal of the area 1–3 writes that would take a settled obligation out', () => {
  const settled = (obligations?: string[]) =>
    new HttpErrorResponse({
      status: 409,
      error: {
        type: 'https://my-api-doc.dev/problems/obligation-settled',
        title: 'obligation-settled',
        status: 409,
        ...(obligations ? { obligations } : {}),
      },
    });

  it('names the settled obligations, for a move, a terms save and a conversion undo alike', () => {
    const message =
      'تعهد «پیش‌پرداخت»، «قسط 1 فاکتور 10347» تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.';
    const error = settled(['پیش‌پرداخت', 'قسط 1 فاکتور 10347']);

    expect(proformaMoveRefusal(error)).toEqual({ message, onReason: false });
    expect(settlementRefusal(error)).toEqual({ message, onReason: false });
    expect(conversionRefusal(error)).toEqual({ message, onReason: false });
  });

  it('says it as the contract does when the titles are missing', () => {
    expect(proformaMoveRefusal(settled()).message).toBe(
      'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
    );
  });
});

describe('isReceiptDecisionStale', () => {
  it.each([
    'customer-account-changed',
    'receipt-not-found',
    'receipt-already-to-sales',
    'receipt-already-set-aside',
  ])('takes %s to mean that the row on screen is old', (type) => {
    expect(isReceiptDecisionStale(problem(type, 409))).toBe(true);
  });

  it.each(['receipt-has-settlements', 'proforma-move-reason-required', 'sales-data-unavailable'])(
    'does not take %s for that',
    (type) => {
      expect(isReceiptDecisionStale(problem(type, 400))).toBe(false);
    },
  );
});

describe('accountRefusal', () => {
  it.each([
    ['customer-account-not-found', 404, 'حساب این مشتری یافت نشد.'],
    ['customer-account-changed', 409, 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.'],
    ['receipt-not-found', 404, 'این دریافت در حساب این مشتری یافت نشد.'],
    ['receipt-not-to-sales', 400, 'این دریافت به فروش تخصیص نیافته است.'],
    ['proforma-not-found', 404, 'این پیش‌فاکتور دیگر در پیش‌فاکتورهای فروش نوسا نیست.'],
    // The same type for a pro-forma's obligation and (area 3b) an invoice's.
    ['obligation-not-found', 404, 'این تعهد یافت نشد.'],
    ['sales-invoice-not-found', 404, 'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.'],
    [
      'invoice-settled-from-another-account',
      400,
      'این فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
    ],
    ['obligation-of-another-customer', 400, 'این تعهد متعلق به مشتری دیگری است.'],
    ['obligation-not-firm', 400, 'فقط تعهد قطعی فعال تسویه می شود.'],
    [
      'proforma-settled-from-another-account',
      400,
      'این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
    ],
    ['settlement-amount-zero', 400, 'مبلغ باید بیشتر از صفر باشد.'],
    ['receipt-amount-exceeded', 400, 'مبلغ بیش از مانده این دریافت است.'],
    ['obligation-amount-exceeded', 400, 'مبلغ بیش از باقی‌مانده این تعهد است.'],
    ['credit-balance-exceeded', 400, 'مبلغ بیش از اعتبار حساب مشتری است.'],
    ['settlement-not-found', 404, 'این تسویه یافت نشد.'],
    ['settlement-already-undone', 400, 'این تسویه قبلاً برگشته است.'],
    ['credit-already-spent', 400, 'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.'],
    [
      'receipt-has-settlements',
      400,
      'از این دریافت تخصیص یا انتقال به اعتبار ثبت شده است؛ ابتدا آن را برگردانید.',
    ],
    ['receipt-already-to-sales', 409, 'این دریافت پیش‌تر به فروش تخصیص یافته است.'],
    ['receipt-already-set-aside', 409, 'این دریافت پیش‌تر کنار گذاشته شده است.'],
    ['cheque-not-bounced', 400, 'این دریافت چک برگشتی نیست.'],
    ['bounced-cheque-unused', 400, 'از این چک تخصیص یا انتقال به اعتباری فعال نیست.'],
    ['cheque-already-awaiting', 400, 'این چک پیش‌تر در انتظار وصول ثبت شده است.'],
    ['cheque-bounced', 400, 'این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.'],
    ['credit-balance-negative', 400, 'با این مبلغ اعتبار حساب مشتری منفی می شود.'],
    ['sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.'],
    // Finance area 7: a return's decision and its undo.
    ['return-not-found', 404, 'این مرجوعی یافت نشد.'],
    ['return-amount-changed', 409, 'مبلغ این مرجوعی در نوسا تغییر کرده است؛ دوباره ببینید.'],
    ['return-already-decided', 409, 'این مرجوعی تعیین تکلیف شده است.'],
    [
      'return-before-start',
      400,
      'فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.',
    ],
    ['return-invoice-not-converted', 400, 'ابتدا فاکتور را تبدیل کنید.'],
    ['return-invoice-without-terms', 400, 'ابتدا شرایط تسویه فاکتور را ثبت کنید.'],
    ['return-cheque-undecided', 409, 'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.'],
    [
      'return-reduction-mismatch',
      400,
      'مبلغی که باید از تعهدات کسر شود تغییر کرده است؛ دوباره ببینید.',
    ],
    ['return-forecast-amount-invalid', 400, 'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.'],
    ['return-forecast-before-return', 400, 'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.'],
    ['return-decision-not-found', 404, 'این تصمیم یافت نشد.'],
    [
      'returned-forecast-converted',
      409,
      'پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن تبدیل را برگردانید.',
    ],
    ['invoice-obligation-not-found', 404, 'این تعهد یافت نشد.'],
    ['proforma-not-approved', 409, 'این پیش‌فاکتور تأییدشده نیست.'],
    [
      'proforma-changed',
      409,
      'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
    ],
  ])('words %s in Persian, for the dialog’s alert', (type, status, message) => {
    expect(accountRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  // Issue 193.
  it.each([
    ['opening-obligation-amount-zero', 400, 'مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.'],
    ['opening-obligation-not-found', 404, 'این تعهد اولیه یافت نشد.'],
    ['opening-obligation-already-undone', 400, 'این تعهد اولیه قبلاً برگشته است.'],
  ])('words an opening obligation’s %s', (type, status, message) => {
    expect(accountRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  it('words a settled opening obligation without repeating the title the API names', () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: {
        type: 'https://my-api-doc.dev/problems/obligation-settled',
        title: 'obligation-settled',
        status: 409,
        obligations: ['تعهد اولیه'],
      },
    });

    expect(accountRefusal(refusal)).toEqual({
      message: 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
      onReason: false,
    });
  });

  it.each(['opening-obligation-not-found', 'opening-obligation-already-undone'])(
    'takes %s for a write overtaken',
    (type) => {
      expect(isReturnStale(problem(type, 400))).toBe(true);
    },
  );

  it('puts a missing reason on the «دلیل» field', () => {
    expect(accountRefusal(problem('proforma-move-reason-required', 400))).toEqual({
      message: 'دلیل را بنویسید.',
      onReason: true,
    });
  });

  it('says access is denied on a 403, and the server could not be reached on a status 0', () => {
    expect(accountRefusal(new HttpErrorResponse({ status: 403 })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
    expect(accountRefusal(new HttpErrorResponse({ status: 0 })).message).toBe(
      'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.',
    );
  });

  it('falls back to a general failure, never echoing the API', () => {
    expect(
      accountRefusal(
        new HttpErrorResponse({
          status: 500,
          error: { type: 'https://my-api-doc.dev/problems/unknown', detail: 'boom' },
        }),
      ).message,
    ).toBe('تغییرات ثبت نشد. دوباره تلاش کنید.');
  });

  it('tells a stale version apart, so the page reads the account again', () => {
    expect(isAccountChanged(problem('customer-account-changed', 409))).toBe(true);
    expect(isAccountChanged(problem('receipt-amount-exceeded', 400))).toBe(false);
  });

  it.each([
    ['customer-account-changed', true],
    ['proforma-changed', true],
    ['return-amount-changed', true],
    ['return-already-decided', true],
    ['return-not-found', true],
    ['return-before-start', true],
    ['return-invoice-not-converted', true],
    ['return-invoice-without-terms', true],
    ['return-cheque-undecided', true],
    ['obligation-not-found', true],
    ['invoice-obligation-not-found', true],
    ['obligation-amount-exceeded', true],
    ['obligation-of-another-customer', true],
    ['proforma-settled-from-another-account', true],
    ['invoice-settled-from-another-account', true],
    ['return-reduction-mismatch', true],
    ['proforma-not-approved', true],
    // The undo's own.
    ['return-decision-not-found', true],
    ['settlement-already-undone', true],
    ['returned-forecast-converted', true],
    // Worth sending again, or put right in the dialog.
    ['sales-data-unavailable', false],
    ['credit-already-spent', false],
    ['return-forecast-amount-invalid', false],
    ['return-forecast-before-return', false],
  ])('tells whether a return’s write was overtaken (%s: %s)', (type, stale) => {
    expect(isReturnStale(problem(type, 409))).toBe(stale);
  });

  it('never takes an unreachable server for an overtaken return', () => {
    expect(isReturnStale(new HttpErrorResponse({ status: 0 }))).toBe(false);
    expect(isReturnStale(new HttpErrorResponse({ status: 500 }))).toBe(false);
  });

  it('says the total the server now requires of a return’s reductions', () => {
    const mismatch = new HttpErrorResponse({
      status: 400,
      error: {
        type: 'https://my-api-doc.dev/problems/return-reduction-mismatch',
        detail: 'جمع کسر از تعهدات باید 9,500,000 ریال باشد.',
      },
    });

    expect(accountRefusal(mismatch).message).toBe('جمع کسر از تعهدات باید ۹٬۵۰۰٬۰۰۰ ریال باشد.');
  });

  it('refuses a conversion’s undo and an invoice’s terms while its return is decided', () => {
    const message = 'برای این فاکتور مرجوعی تعیین تکلیف شده است؛ ابتدا آن تصمیم را برگردانید.';
    expect(conversionRefusal(problem('invoice-return-decided', 409)).message).toBe(message);
    expect(invoiceTermsRefusal(problem('invoice-return-decided', 409)).message).toBe(message);
  });
});

// Finance area 3b: saving and removing the terms of an invoice without a pro-forma.
describe('invoiceTermsRefusal', () => {
  it.each([
    ['sales-invoice-not-found', 404, 'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.'],
    [
      'invoice-agreement-changed',
      409,
      'شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
    ],
    ['sales-invoice-amount-changed', 409, 'مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.'],
    ['obligation-settled', 409, 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.'],
    [
      'invoice-still-converted',
      409,
      'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.',
    ],
    ['invoice-terms-missing', 409, 'این فاکتور شرایط تسویه ندارد.'],
    ['settlement-terms-multiple-remainders', 400, 'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.'],
    ['invoice-term-due-before-invoice', 400, 'تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.'],
    [
      'invoice-terms-total-mismatch',
      400,
      'مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.',
    ],
    [
      'settlement-remainder-zero',
      400,
      'الباقی صفر می شود؛ ردیف الباقی را بردارید یا مبالغ دیگر را کم کنید.',
    ],
    ['settlement-amount-zero', 400, 'مبلغ باید بیشتر از صفر باشد.'],
    ['validation-error', 400, 'اطلاعات واردشده کامل یا درست نیست؛ ردیف‌ها را بررسی کنید.'],
    ['sales-data-unavailable', 503, 'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.'],
    ['something-new', 409, 'تغییرات ثبت نشد. دوباره تلاش کنید.'],
  ])('words %s in Persian, for the dialog’s alert', (type, status, message) => {
    expect(invoiceTermsRefusal(problem(type, status))).toEqual({ message, onReason: false });
  });

  it('puts a missing reason on the «دلیل» field', () => {
    expect(invoiceTermsRefusal(problem('proforma-move-reason-required', 400))).toEqual({
      message: 'دلیل را بنویسید.',
      onReason: true,
    });
  });

  it('says access is denied on a 403', () => {
    expect(invoiceTermsRefusal(new HttpErrorResponse({ status: 403 })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
  });

  it('tells a stale version or amount from every other refusal', () => {
    expect(isInvoiceStale(problem('invoice-agreement-changed', 409))).toBe(true);
    expect(isInvoiceStale(problem('sales-invoice-amount-changed', 409))).toBe(true);
    expect(isInvoiceStale(problem('invoice-still-converted', 409))).toBe(false);
  });
});

// Finance area 7b: ending a pro-forma, and its links.
describe('agreement changes', () => {
  const WORDS = {
    'proforma-has-unconverted-invoices': 'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
    'proforma-cheque-bounced':
      'چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.',
    'proforma-without-detail-code':
      'این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.',
    'proforma-settled-from-another-account':
      'این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
    'proforma-has-converted-invoices':
      'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
    'proforma-ending-changed': 'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.',
  };

  it.each(Object.entries(WORDS))('words %s alike for a move and a replacement', (type, message) => {
    expect(proformaMoveRefusal(problem(type, 409))).toEqual({ message, onReason: false });
    expect(linkRefusal(problem(type, 409))).toEqual({ message, onReason: false });
  });

  it('says a replaced pro-forma is freed by removing the link', () => {
    expect(proformaMoveRefusal(problem('proforma-replaced', 409)).message).toBe(
      'این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.',
    );
  });

  it.each([
    ['proforma-status-changed', true],
    ['proforma-move-not-allowed', true],
    ['proforma-not-found', true],
    ['proforma-replaced', true],
    ['obligation-settled', true],
    ...Object.keys(WORDS).map((type) => [type, true] as const),
    ['proforma-move-reason-required', false],
    ['sales-data-unavailable', false],
  ] as const)('tells whether a move was overtaken (%s: %s)', (type, stale) => {
    expect(isProformaMoveStale(problem(type, 409))).toBe(stale);
  });

  it.each([
    [
      'proforma-not-linkable',
      'برای پیش‌فاکتور باطل، مختومه یا بدون مشتری پیوند ثبت نمی شود.',
      'proforma',
    ],
    [
      'proforma-already-linked',
      'این پیش‌فاکتور پیوند دیگری دارد؛ ابتدا آن را حذف کنید.',
      'proforma',
    ],
    ['proforma-link-not-found', 'این پیوند یافت نشد.', 'proforma'],
    ['linked-proforma-not-found', 'پیش‌فاکتور قبلی یافت نشد.', 'target'],
    ['linked-proforma-of-another-customer', 'پیش‌فاکتور قبلی برای مشتری دیگری است.', 'target'],
    ['proforma-link-circular', 'این دو پیش‌فاکتور از قبل به هم پیوند دارند.', 'target'],
    ['proforma-already-replaced', 'پیش‌فاکتور قبلی از پیش جایگزین شده است.', 'target'],
    ['proforma-void', 'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.', 'target'],
    [
      'proforma-status-changed',
      'وضعیت پیش‌فاکتور انتخاب‌شده در این فاصله تغییر کرده است؛ دوباره ببینید.',
      'target',
    ],
    [
      'proforma-ending-changed',
      'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.',
      'target',
    ],
  ] as const)('words a link’s %s and says which side is stale', (type, message, stale) => {
    expect(linkRefusal(problem(type, 409))).toEqual({ message, onReason: false });
    expect(linkStaleness(problem(type, 409))).toBe(stale);
  });

  it('keeps what can be sent again, or put right, apart from what is stale', () => {
    expect(linkStaleness(problem('sales-data-unavailable', 503))).toBeUndefined();
    expect(linkStaleness(problem('proforma-move-reason-required', 400))).toBeUndefined();
    expect(linkStaleness(new HttpErrorResponse({ status: 0 }))).toBeUndefined();
    expect(linkRefusal(problem('proforma-move-reason-required', 400)).onReason).toBe(true);
    expect(linkRefusal(new HttpErrorResponse({ status: 403 })).message).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
    expect(linkRefusal(problem('something-new', 409)).message).toBe(
      'تغییرات ثبت نشد. دوباره تلاش کنید.',
    );
  });
});
