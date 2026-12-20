import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { isProformaStatusChanged, proformaMoveRefusal } from './server-errors';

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
