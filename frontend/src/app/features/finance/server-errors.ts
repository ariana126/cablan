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

const OBLIGATION_SETTLED = 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.';

/**
 * Finance area 4's refusal of an area 1–3 write that would take out a settled obligation — a step
 * back, a void, a terms save, a conversion undo — naming the obligations when the API lists them.
 */
function obligationSettledMessage(problem: ProblemDetails): string {
  const titles = (problem.obligations ?? []).map((title) => `«${title}»`).join('، ');
  return titles === ''
    ? OBLIGATION_SETTLED
    : `تعهد ${titles} تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.`;
}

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
  if (problem.type === PROBLEM.obligationSettled) {
    return alert(obligationSettledMessage(problem));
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
    case PROBLEM.obligationSettled:
      return alert(obligationSettledMessage(problem));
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
  // Finance area 3b: the same sale is never owed twice.
  [PROBLEM.invoiceHasOwnTerms]:
    'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.',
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
  if (problem.type === PROBLEM.obligationSettled) {
    return alert(obligationSettledMessage(problem));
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

const SALES_INVOICE_NOT_FOUND = 'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.';

/**
 * Finance area 4's refusals of a customer account's writes — allocating, moving to credit, spending
 * credit, the undos, setting aside and bringing back, the opening credit, and (area 5) the two
 * decisions on a bounced cheque — by problem `type`, worded
 * as the pinned contract words them for the API. A missing reason is the «دلیل» field's error;
 * everything else the open dialog's alert.
 */
const ACCOUNT_MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.customerAccountNotFound]: 'حساب این مشتری یافت نشد.',
  [PROBLEM.customerAccountChanged]: 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
  [PROBLEM.receiptNotFound]: 'این دریافت در حساب این مشتری یافت نشد.',
  [PROBLEM.receiptSetAside]: 'این دریافت خارج از فرآیند فروش است.',
  [PROBLEM.proformaNotFound]: MESSAGES[PROBLEM.proformaNotFound],
  [PROBLEM.obligationNotFound]: 'این تعهد یافت نشد.',
  [PROBLEM.obligationOfAnotherCustomer]: 'این تعهد متعلق به مشتری دیگری است.',
  [PROBLEM.obligationNotFirm]: 'فقط تعهد قطعی فعال تسویه می شود.',
  [PROBLEM.proformaSettledFromAnotherAccount]:
    'این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
  // Finance area 3b: an invoice's obligation is settled here like a pro-forma's.
  [PROBLEM.salesInvoiceNotFound]: SALES_INVOICE_NOT_FOUND,
  [PROBLEM.invoiceSettledFromAnotherAccount]:
    'این فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
  [PROBLEM.settlementAmountZero]: 'مبلغ باید بیشتر از صفر باشد.',
  [PROBLEM.receiptAmountExceeded]: 'مبلغ بیش از مانده این دریافت است.',
  [PROBLEM.obligationAmountExceeded]: 'مبلغ بیش از باقی‌مانده این تعهد است.',
  [PROBLEM.creditBalanceExceeded]: 'مبلغ بیش از اعتبار حساب مشتری است.',
  [PROBLEM.settlementNotFound]: 'این تسویه یافت نشد.',
  [PROBLEM.settlementAlreadyUndone]: 'این تسویه قبلاً برگشته است.',
  [PROBLEM.creditAlreadySpent]: 'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.',
  [PROBLEM.receiptHasSettlements]:
    'از این دریافت تخصیص یا انتقال به اعتبار ثبت شده است؛ ابتدا آن را برگردانید.',
  [PROBLEM.receiptAlreadySetAside]: 'این دریافت پیش‌تر از فرآیند فروش خارج شده است.',
  [PROBLEM.receiptNotSetAside]: 'این دریافت خارج از فرآیند فروش نیست.',
  [PROBLEM.chequeBounced]: 'این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.',
  [PROBLEM.chequeNotBounced]: 'این دریافت چک برگشتی نیست.',
  [PROBLEM.bouncedChequeUnused]: 'از این چک تخصیص یا انتقال به اعتباری فعال نیست.',
  [PROBLEM.chequeAlreadyAwaiting]: 'این چک پیش‌تر در انتظار وصول ثبت شده است.',
  [PROBLEM.creditBalanceNegative]: 'با این مبلغ اعتبار حساب مشتری منفی می شود.',
  [PROBLEM.validationError]: 'اطلاعات واردشده کامل یا درست نیست؛ مبلغ‌ها را بررسی کنید.',
  [PROBLEM.salesDataUnavailable]: MESSAGES[PROBLEM.salesDataUnavailable],
};

export function accountRefusal(error: unknown): ProformaMoveRefusal {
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
  return alert(ACCOUNT_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
}

/** Someone else wrote the account since the page read it: the page must read it again. */
export function isAccountChanged(error: unknown): boolean {
  return toProblemDetails(error)?.type === PROBLEM.customerAccountChanged;
}

/**
 * Finance area 3b's refusals of saving or removing an invoice's own terms, by problem `type`, worded
 * as the pinned contract words them for the API. A missing reason is the «دلیل» field's error;
 * everything else the open dialog's alert.
 */
const INVOICE_TERMS_MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.salesInvoiceNotFound]: SALES_INVOICE_NOT_FOUND,
  [PROBLEM.invoiceAgreementChanged]:
    'شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
  [PROBLEM.salesInvoiceAmountChanged]: 'مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.',
  [PROBLEM.invoiceStillConverted]:
    'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.',
  [PROBLEM.invoiceTermsMissing]: 'این فاکتور شرایط تسویه ندارد.',
  [PROBLEM.invoiceTermDueBeforeInvoice]: 'تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.',
  [PROBLEM.invoiceTermsTotalMismatch]: 'مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.',
  [PROBLEM.settlementTermsMultipleRemainders]:
    SETTLEMENT_MESSAGES[PROBLEM.settlementTermsMultipleRemainders],
  [PROBLEM.settlementRemainderZero]: SETTLEMENT_MESSAGES[PROBLEM.settlementRemainderZero],
  [PROBLEM.settlementAmountZero]: ACCOUNT_MESSAGES[PROBLEM.settlementAmountZero],
  [PROBLEM.validationError]: SETTLEMENT_MESSAGES[PROBLEM.validationError],
  [PROBLEM.salesDataUnavailable]: MESSAGES[PROBLEM.salesDataUnavailable],
};

export function invoiceTermsRefusal(error: unknown): ProformaMoveRefusal {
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
  if (problem.type === PROBLEM.obligationSettled) {
    return alert(obligationSettledMessage(problem));
  }
  return alert(INVOICE_TERMS_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
}

/** Something was paid on the invoice since the page read it. */
export function isObligationSettled(error: unknown): boolean {
  return toProblemDetails(error)?.type === PROBLEM.obligationSettled;
}

/** Someone else wrote the terms, or Nosa changed the amount, since the page read the invoice. */
export function isInvoiceStale(error: unknown): boolean {
  const type = toProblemDetails(error)?.type;
  return type === PROBLEM.invoiceAgreementChanged || type === PROBLEM.salesInvoiceAmountChanged;
}
