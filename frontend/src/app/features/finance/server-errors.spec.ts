import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  conversionRefusal,
  isConversionStale,
  isProformaChanged,
  isProformaStatusChanged,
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
