import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';

const ACCESS_DENIED = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';
const GENERIC = 'تغییر وضعیت ثبت نشد. دوباره تلاش کنید.';

export const REASON_REQUIRED = 'دلیل را بنویسید.';

/**
 * The refusals of a pro-forma move, by problem `type` (never `detail`), each worded here in Persian
 * — the same sentences the pinned contract gives the API, so the two read alike. Only a missing
 * reason belongs to a field; everything else is the open dialog's alert.
 */
const MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.proformaStatusChanged]:
    'وضعیت این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
  [PROBLEM.proformaMoveNotAllowed]: 'این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.',
  [PROBLEM.approvalDateInFuture]: 'تاریخ تأیید نمی تواند بعد از امروز باشد.',
  [PROBLEM.approvalDateBeforeProforma]: 'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  [PROBLEM.proformaExpired]:
    'اعتبار این پیش‌فاکتور به پایان رسیده است؛ پیش‌فاکتور جدیدی با تاریخ اعتبار جدید در نوسا صادر کنید.',
  [PROBLEM.proformaNotFound]: 'این پیش‌فاکتور دیگر در پیش‌فاکتورهای فروش نوسا نیست.',
  [PROBLEM.salesDataUnavailable]: 'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.',
};

export interface ProformaMoveRefusal {
  readonly message: string;
  /** Whether it belongs under the «دلیل» field rather than in the dialog's alert. */
  readonly onReason: boolean;
}

export function proformaMoveRefusal(error: unknown): ProformaMoveRefusal {
  const alert = (message: string): ProformaMoveRefusal => ({ message, onReason: false });
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return alert(ACCESS_DENIED);
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return alert(error instanceof HttpErrorResponse && error.status === 0 ? UNREACHABLE : GENERIC);
  }
  if (problem.type === PROBLEM.proformaMoveReasonRequired) {
    return { message: REASON_REQUIRED, onReason: true };
  }
  return alert(MESSAGES[problem.type] ?? GENERIC);
}

/** Someone else moved the pro-forma since the page read it: the page must read it again. */
export function isProformaStatusChanged(error: unknown): boolean {
  return toProblemDetails(error)?.type === PROBLEM.proformaStatusChanged;
}
