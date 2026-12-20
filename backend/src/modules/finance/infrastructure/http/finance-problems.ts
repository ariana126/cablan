import { HttpStatus } from '@nestjs/common';

// Kept apart from the Swagger schemas: the exception mapper reads these, and
// the framework's exception filter loads that mapper while
// `@framework/infrastructure` is still loading, so nothing here may import it.

export interface FinanceProblem {
  readonly type: string;
  readonly title: string;
  readonly status: HttpStatus;
  readonly detail: string;
}

/** Finance's problem types — slugs and Persian details pinned in the plan's contract. */
export const FINANCE_PROBLEMS = {
  salesDataUnavailable: {
    type: 'sales-data-unavailable',
    title: 'Sales Data Unavailable',
    status: HttpStatus.SERVICE_UNAVAILABLE,
    detail: 'اطلاعات نوسا در دسترس نیست',
  },
  proformaNotFound: {
    type: 'proforma-not-found',
    title: 'Proforma Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این پیش‌فاکتور در اطلاعات فروش یافت نشد.',
  },
  proformaStatusChanged: {
    type: 'proforma-status-changed',
    title: 'Proforma Status Changed',
    status: HttpStatus.CONFLICT,
    detail:
      'وضعیت این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
  },
  proformaMoveNotAllowed: {
    type: 'proforma-move-not-allowed',
    title: 'Proforma Move Not Allowed',
    status: HttpStatus.CONFLICT,
    detail: 'این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.',
  },
  proformaMoveReasonRequired: {
    type: 'proforma-move-reason-required',
    title: 'Proforma Move Reason Required',
    status: HttpStatus.BAD_REQUEST,
    detail: 'دلیل را بنویسید.',
  },
  approvalDateInFuture: {
    type: 'approval-date-in-future',
    title: 'Approval Date In Future',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ تأیید نمی تواند بعد از امروز باشد.',
  },
  approvalDateBeforeProforma: {
    type: 'approval-date-before-proforma',
    title: 'Approval Date Before Proforma',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  },
  proformaExpired: {
    type: 'proforma-expired',
    title: 'Proforma Expired',
    status: HttpStatus.CONFLICT,
    detail:
      'اعتبار این پیش‌فاکتور به پایان رسیده است؛ پیش‌فاکتور جدیدی با تاریخ اعتبار جدید در نوسا صادر کنید.',
  },
} as const satisfies Record<string, FinanceProblem>;
