import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, ProblemDetails, toProblemDetails } from '../../core/http/problem-details';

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
  // Finance area 3: a step back or a void while an invoice is converted.
  [PROBLEM.proformaHasConvertedInvoices]:
    'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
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

const SETTLEMENT_GENERIC = 'تغییرات ثبت نشد. دوباره تلاش کنید.';

/**
 * Finance area 2's refusals of a save of the terms or the delivery schedule, by problem `type`,
 * worded as the pinned contract words them for the API. A missing reason is the «دلیل» field's
 * error; everything else the open dialog's alert.
 */
const SETTLEMENT_MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.proformaChanged]:
    'این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.',
  [PROBLEM.settlementNotEditable]:
    'شرایط تسویه و برنامه تحویل پیش‌فاکتور باطل یا مختومه تغییر نمی کند؛ ابتدا آن را بازگشایی کنید.',
  [PROBLEM.settlementTermsMultipleRemainders]: 'فقط یک ردیف شرایط تسویه می تواند الباقی باشد.',
  [PROBLEM.settlementPrepaymentDueBasis]:
    'سررسید پیش‌پرداخت باید تاریخی ثابت یا چند روز پس از تأیید باشد.',
  [PROBLEM.settlementDueDateBeforeProforma]: 'تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  [PROBLEM.settlementTermsExceedFinalAmount]:
    'مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.',
  [PROBLEM.settlementRemainderZero]:
    'الباقی صفر می شود؛ ردیف الباقی را بردارید یا مبالغ دیگر را کم کنید.',
  [PROBLEM.deliveryDateBeforeProforma]: 'تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
  [PROBLEM.validationError]: 'اطلاعات واردشده کامل یا درست نیست؛ ردیف‌ها را بررسی کنید.',
  [PROBLEM.proformaNotFound]: MESSAGES[PROBLEM.proformaNotFound],
  [PROBLEM.salesDataUnavailable]: MESSAGES[PROBLEM.salesDataUnavailable],
  // Finance area 3: the terms of a pro-forma with a converted invoice.
  [PROBLEM.settlementTermsLockedByConversion]:
    'شرایط تسویه پیش‌فاکتوری که فاکتور تبدیل‌شده دارد تغییر نمی کند؛ ابتدا تبدیل‌ها را برگردانید.',
};

/**
 * Words a refused save. The two refusals about a delivery name it by number, which the API puts in
 * its `detail` only: `deliveryOf` is the dialog's own answer — the delivery the terms in
 * `delivery-in-use`'s `terms` follow, the one a term names that the schedule lacks.
 */
export function settlementRefusal(
  error: unknown,
  deliveryOf: (problem: ProblemDetails) => number | undefined = () => undefined,
): ProformaMoveRefusal {
  const alert = (message: string): ProformaMoveRefusal => ({ message, onReason: false });
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return alert(ACCESS_DENIED);
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return alert(
      error instanceof HttpErrorResponse && error.status === 0 ? UNREACHABLE : SETTLEMENT_GENERIC,
    );
  }
  switch (problem.type) {
    case PROBLEM.proformaMoveReasonRequired:
      return { message: REASON_REQUIRED, onReason: true };
    case PROBLEM.deliveryInUse: {
      const delivery = deliveryOf(problem);
      const titles = (problem.terms ?? []).map((title) => `«${title}»`).join('، ');
      return alert(
        `${delivery === undefined ? 'این تحویل' : `تحویل ${delivery}`} در ${titles || 'شرایط تسویه'} استفاده شده است و حذف نمی شود.`,
      );
    }
    case PROBLEM.settlementDeliveryNotFound: {
      const delivery = deliveryOf(problem);
      return alert(
        delivery === undefined
          ? 'تحویلی که شرایط تسویه به آن وابسته است در برنامه تحویل این پیش‌فاکتور نیست.'
          : `تحویل ${delivery} در برنامه تحویل این پیش‌فاکتور نیست.`,
      );
    }
    default:
      return alert(SETTLEMENT_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
  }
}

/** Someone else wrote the pro-forma since the page read it: the page must read it again. */
export function isProformaChanged(error: unknown): boolean {
  return toProblemDetails(error)?.type === PROBLEM.proformaChanged;
}

/**
 * Finance area 3's refusals of an invoice's conversion proposal, its conversion and its undo, by
 * problem `type`, worded as the pinned contract words them for the API. A missing reason is the
 * «دلیل» field's error; everything else the open dialog's alert.
 */
const CONVERSION_MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.proformaInvoiceNotFound]: 'این فاکتور در نوسا از روی این پیش‌فاکتور صادر نشده است.',
  [PROBLEM.proformaChanged]: SETTLEMENT_MESSAGES[PROBLEM.proformaChanged],
  [PROBLEM.invoiceAmountChanged]:
    'مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.',
  [PROBLEM.proformaNotApproved]: 'این پیش‌فاکتور تأییدشده نیست.',
  [PROBLEM.settlementTermsIncomplete]:
    'شرایط تسویه این پیش‌فاکتور کامل نیست؛ ابتدا آن را کامل کنید.',
  [PROBLEM.obligationsMismatch]:
    'مبلغ نهایی این پیش‌فاکتور در نوسا با تعهدات آن نمی خواند؛ ابتدا شرایط تسویه را دوباره ثبت کنید.',
  [PROBLEM.invoiceAlreadyConverted]: 'این فاکتور قبلاً برای این پیش‌فاکتور تبدیل شده است.',
  [PROBLEM.invoiceAmountZero]: 'مبلغ این فاکتور برای این پیش‌فاکتور صفر است.',
  [PROBLEM.validationError]: SETTLEMENT_MESSAGES[PROBLEM.validationError],
  [PROBLEM.conversionFirmAmountZero]: 'مبلغ هر تعهد قطعی باید بیشتر از صفر باشد.',
  [PROBLEM.settlementDueDateBeforeProforma]:
    SETTLEMENT_MESSAGES[PROBLEM.settlementDueDateBeforeProforma],
  [PROBLEM.conversionFirmTotalMismatch]: 'جمع تعهدات قطعی باید با مبلغ قابل تبدیل برابر باشد.',
  [PROBLEM.conversionForecastBelowZero]: 'هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.',
  [PROBLEM.conversionShrinkTotalMismatch]:
    'جمع کاهش پیش‌بینی ها باید با مبلغ قابل تبدیل برابر باشد.',
  [PROBLEM.invoiceConversionNotFound]: 'این فاکتور برای این پیش‌فاکتور تبدیل نشده است.',
  [PROBLEM.proformaNotFound]: MESSAGES[PROBLEM.proformaNotFound],
  [PROBLEM.salesDataUnavailable]: MESSAGES[PROBLEM.salesDataUnavailable],
};

export function conversionRefusal(error: unknown): ProformaMoveRefusal {
  const alert = (message: string): ProformaMoveRefusal => ({ message, onReason: false });
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return alert(ACCESS_DENIED);
  }
  const problem = toProblemDetails(error);
  if (problem === undefined) {
    return alert(
      error instanceof HttpErrorResponse && error.status === 0 ? UNREACHABLE : SETTLEMENT_GENERIC,
    );
  }
  if (problem.type === PROBLEM.proformaMoveReasonRequired) {
    return { message: REASON_REQUIRED, onReason: true };
  }
  return alert(CONVERSION_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
}

/**
 * Someone else wrote the pro-forma, or Nosa changed the invoice's amount, since the proposal was
 * read: the page reads the pro-forma again and the conversion dialog its proposal.
 */
export function isConversionStale(error: unknown): boolean {
  const type = toProblemDetails(error)?.type;
  return type === PROBLEM.proformaChanged || type === PROBLEM.invoiceAmountChanged;
}
