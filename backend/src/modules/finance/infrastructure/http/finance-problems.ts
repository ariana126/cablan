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
  // Area 2 — settlement terms and the delivery schedule.
  proformaChanged: {
    type: 'proforma-changed',
    title: 'Proforma Changed',
    status: HttpStatus.CONFLICT,
    detail:
      'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
  },
  settlementNotEditable: {
    type: 'settlement-not-editable',
    title: 'Settlement Not Editable',
    status: HttpStatus.CONFLICT,
    detail:
      'شرایط تسویه و برنامه تحویل پیش‌فاکتور باطل یا مختومه تغییر نمی کند؛ ابتدا آن را بازگشایی کنید.',
  },
  settlementTermsMultipleRemainders: {
    type: 'settlement-terms-multiple-remainders',
    title: 'Settlement Terms Multiple Remainders',
    status: HttpStatus.BAD_REQUEST,
    detail: 'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.',
  },
  settlementPrepaymentDueBasis: {
    type: 'settlement-prepayment-due-basis',
    title: 'Settlement Prepayment Due Basis',
    status: HttpStatus.BAD_REQUEST,
    detail: 'سررسید پیش‌پرداخت باید تاریخی ثابت یا چند روز پس از تأیید باشد.',
  },
  settlementDueDateBeforeProforma: {
    type: 'settlement-due-date-before-proforma',
    title: 'Settlement Due Date Before Proforma',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  },
  settlementDeliveryNotFound: {
    type: 'settlement-delivery-not-found',
    title: 'Settlement Delivery Not Found',
    status: HttpStatus.BAD_REQUEST,
    // The delivery's number in place of 1 (`settlementDeliveryNotFoundDetail`).
    detail: 'تحویل 1 در برنامه تحویل این پیش‌فاکتور نیست.',
  },
  settlementTermsExceedFinalAmount: {
    type: 'settlement-terms-exceed-final-amount',
    title: 'Settlement Terms Exceed Final Amount',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.',
  },
  settlementRemainderZero: {
    type: 'settlement-remainder-zero',
    title: 'Settlement Remainder Zero',
    status: HttpStatus.BAD_REQUEST,
    detail:
      'الباقی صفر می شود؛ ردیف الباقی را بردارید یا مبالغ دیگر را کم کنید.',
  },
  deliveryDateBeforeProforma: {
    type: 'delivery-date-before-proforma',
    title: 'Delivery Date Before Proforma',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  },
  deliveryInUse: {
    type: 'delivery-in-use',
    title: 'Delivery In Use',
    status: HttpStatus.CONFLICT,
    // The delivery and the terms naming it in place of the example's (`deliveryInUseDetail`).
    detail: 'تحویل 1 در «قسط 1»، «قسط 2» استفاده شده است و حذف نمی شود.',
  },
} as const satisfies Record<string, FinanceProblem>;

/** `settlement-delivery-not-found`'s detail for delivery `deliveryNumber`. */
export function settlementDeliveryNotFoundDetail(
  deliveryNumber: number,
): string {
  return `تحویل ${deliveryNumber} در برنامه تحویل این پیش‌فاکتور نیست.`;
}

/** `delivery-in-use`'s detail for delivery `deliveryNumber` named by `termTitles`. */
export function deliveryInUseDetail(
  deliveryNumber: number,
  termTitles: readonly string[],
): string {
  const titles = termTitles.map((title) => `«${title}»`).join('، ');
  return `تحویل ${deliveryNumber} در ${titles} استفاده شده است و حذف نمی شود.`;
}
