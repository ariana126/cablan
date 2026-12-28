import { HttpErrorResponse } from '@angular/common/http';

import { PROBLEM, ProblemDetails, toProblemDetails } from '../../core/http/problem-details';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { CANDIDATE_REFUSALS, ENDING_BLOCK_REASONS } from './link-labels';
import {
  RETURN_BLOCK_REASONS,
  RETURN_FORECAST_AMOUNT_RANGE,
  returnReductionTotal,
} from './return-labels';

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
  [PROBLEM.proformaHasConvertedInvoices]: ENDING_BLOCK_REASONS['converted-invoices'],
  // Finance area 7b: what else stands in a void's or a close's way, and a replaced one's reopening.
  [PROBLEM.proformaHasUnconvertedInvoices]: ENDING_BLOCK_REASONS['unconverted-invoice'],
  [PROBLEM.proformaSettledFromAnotherAccount]: ENDING_BLOCK_REASONS['other-account'],
  [PROBLEM.proformaChequeBounced]: ENDING_BLOCK_REASONS['bounced-cheque'],
  [PROBLEM.proformaWithoutDetailCode]: ENDING_BLOCK_REASONS['no-detail-code'],
  [PROBLEM.proformaEndingChanged]:
    'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.',
  [PROBLEM.proformaReplaced]: 'این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.',
};

const OBLIGATION_SETTLED = 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.';

/**
 * Finance area 4's refusal of an area 1–3 write that would take out a settled obligation — a step
 * back, a terms save, a conversion undo — naming the obligations when the API lists them.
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

/** What stands in an ending's way or changed what it would do (area 7b), for a move and a replacement. */
const ENDING_STALE = [
  PROBLEM.proformaHasConvertedInvoices,
  PROBLEM.proformaHasUnconvertedInvoices,
  PROBLEM.proformaSettledFromAnotherAccount,
  PROBLEM.proformaChequeBounced,
  PROBLEM.proformaWithoutDetailCode,
  PROBLEM.proformaEndingChanged,
];

/**
 * The refusals of a move with a reason that nothing in its dialog can put right: the page offered it,
 * so the pro-forma, its invoices or its money is no longer as the page showed it.
 */
const MOVE_STALE: ReadonlySet<string> = new Set([
  PROBLEM.proformaStatusChanged,
  PROBLEM.proformaMoveNotAllowed,
  PROBLEM.proformaNotFound,
  PROBLEM.proformaReplaced,
  PROBLEM.obligationSettled,
  ...ENDING_STALE,
]);

/** The page must read the pro-forma again, and the open dialog send nothing more. */
export function isProformaMoveStale(error: unknown): boolean {
  const type = toProblemDetails(error)?.type;
  return type !== undefined && MOVE_STALE.has(type);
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

const INVOICE_RETURN_DECIDED =
  'برای این فاکتور مرجوعی تعیین تکلیف شده است؛ ابتدا آن تصمیم را برگردانید.';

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
  // Finance area 7: an undo while a return of the invoice is decided.
  [PROBLEM.invoiceReturnDecided]: INVOICE_RETURN_DECIDED,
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

const OBLIGATION_NOT_FOUND = 'این تعهد یافت نشد.';
const SALES_INVOICE_NOT_FOUND = 'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.';

/**
 * Finance area 4's refusals of a customer account's writes — allocating, moving to credit, spending
 * credit, the undos, the opening credit, (area 5) the two decisions on a bounced cheque, (area 7) a
 * return's decision and its undo, and the triage of a receipt — by problem `type`, worded as the pinned contract words them for the API. A missing reason is the «دلیل» field's error;
 * everything else the open dialog's alert.
 */
const ACCOUNT_MESSAGES: Readonly<Record<string, string>> = {
  [PROBLEM.customerAccountNotFound]: 'حساب این مشتری یافت نشد.',
  [PROBLEM.customerAccountChanged]: 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
  [PROBLEM.receiptNotFound]: 'این دریافت در حساب این مشتری یافت نشد.',
  [PROBLEM.receiptNotToSales]: 'این دریافت به فروش تخصیص نیافته است.',
  [PROBLEM.proformaNotFound]: MESSAGES[PROBLEM.proformaNotFound],
  [PROBLEM.obligationNotFound]: OBLIGATION_NOT_FOUND,
  [PROBLEM.obligationOfAnotherCustomer]: 'این تعهد متعلق به مشتری دیگری است.',
  [PROBLEM.obligationNotFirm]: 'فقط تعهد قطعی فعال تسویه می شود.',
  [PROBLEM.proformaSettledFromAnotherAccount]: ENDING_BLOCK_REASONS['other-account'],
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
  [PROBLEM.receiptAlreadyToSales]: 'این دریافت پیش‌تر به فروش تخصیص یافته است.',
  [PROBLEM.receiptAlreadySetAside]: 'این دریافت پیش‌تر کنار گذاشته شده است.',
  [PROBLEM.chequeBounced]: 'این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.',
  [PROBLEM.chequeNotBounced]: 'این دریافت چک برگشتی نیست.',
  [PROBLEM.bouncedChequeUnused]: 'از این چک تخصیص یا انتقال به اعتباری فعال نیست.',
  [PROBLEM.chequeAlreadyAwaiting]: 'این چک پیش‌تر در انتظار وصول ثبت شده است.',
  [PROBLEM.creditBalanceNegative]: 'با این مبلغ اعتبار حساب مشتری منفی می شود.',
  // Opening obligations: their recording and undo.
  [PROBLEM.openingObligationAmountZero]: 'مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.',
  [PROBLEM.openingObligationNotFound]: 'این تعهد اولیه یافت نشد.',
  [PROBLEM.openingObligationAlreadyUndone]: 'این تعهد اولیه قبلاً برگشته است.',
  // Finance area 7: a return's decision and its undo.
  [PROBLEM.returnNotFound]: 'این مرجوعی یافت نشد.',
  [PROBLEM.returnAmountChanged]: 'مبلغ این مرجوعی در نوسا تغییر کرده است؛ دوباره ببینید.',
  [PROBLEM.returnAlreadyDecided]: 'این مرجوعی تعیین تکلیف شده است.',
  [PROBLEM.returnBeforeStart]:
    'فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.',
  [PROBLEM.returnInvoiceNotConverted]: RETURN_BLOCK_REASONS['invoice-not-converted'],
  [PROBLEM.returnInvoiceWithoutTerms]: RETURN_BLOCK_REASONS['invoice-without-terms'],
  [PROBLEM.returnChequeUndecided]: RETURN_BLOCK_REASONS['bounced-cheque'],
  [PROBLEM.invoiceObligationNotFound]: OBLIGATION_NOT_FOUND,
  [PROBLEM.returnForecastAmountInvalid]: RETURN_FORECAST_AMOUNT_RANGE,
  [PROBLEM.returnForecastBeforeReturn]: 'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.',
  [PROBLEM.returnDecisionNotFound]: 'این تصمیم یافت نشد.',
  [PROBLEM.returnedForecastConverted]:
    'پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن تبدیل را برگردانید.',
  [PROBLEM.proformaNotApproved]: CONVERSION_MESSAGES[PROBLEM.proformaNotApproved],
  [PROBLEM.proformaChanged]: SETTLEMENT_MESSAGES[PROBLEM.proformaChanged],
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
  if (problem.type === PROBLEM.returnReductionMismatch) {
    return alert(reductionMismatchMessage(problem));
  }
  // Only an opening obligation's undo meets it here, and the one title the API names says nothing.
  if (problem.type === PROBLEM.obligationSettled) {
    return alert(OBLIGATION_SETTLED);
  }
  return alert(ACCOUNT_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
}

/**
 * The total the server requires now, which only its `detail` carries: the figure alone is read from
 * it, never the wording, and a detail without one still gets a true sentence.
 */
function reductionMismatchMessage({ detail }: ProblemDetails): string {
  const required = /\d[\d,]*/.exec(detail ?? '')?.[0].replaceAll(',', '');
  return required === undefined
    ? 'مبلغی که باید از تعهدات کسر شود تغییر کرده است؛ دوباره ببینید.'
    : returnReductionTotal(formatPersianNumber(Number(required)));
}

/** Someone else wrote the account since the page read it: the page must read it again. */
export function isAccountChanged(error: unknown): boolean {
  return toProblemDetails(error)?.type === PROBLEM.customerAccountChanged;
}

/** The refusals of a receipt's triage that mean its row is old: the list must be read again. */
const RECEIPT_DECISION_STALE: ReadonlySet<string> = new Set([
  PROBLEM.customerAccountChanged,
  PROBLEM.receiptNotFound,
  PROBLEM.receiptAlreadyToSales,
  PROBLEM.receiptAlreadySetAside,
]);

export function isReceiptDecisionStale(error: unknown): boolean {
  const type = toProblemDetails(error)?.type;
  return type !== undefined && RECEIPT_DECISION_STALE.has(type);
}

/**
 * The refusals of a return's decision or its undo (area 7) that no change in the dialog can put
 * right: the account, the return, its invoice, its obligations or its pro-forma is no longer as the
 * page showed it. The dialog checks amounts and totals itself, so the API's own word on them means
 * the proposal is old.
 */
const RETURN_STALE: ReadonlySet<string> = new Set([
  PROBLEM.customerAccountChanged,
  PROBLEM.proformaChanged,
  PROBLEM.proformaNotApproved,
  PROBLEM.returnNotFound,
  PROBLEM.returnAmountChanged,
  PROBLEM.returnAlreadyDecided,
  PROBLEM.returnBeforeStart,
  PROBLEM.returnInvoiceNotConverted,
  PROBLEM.returnInvoiceWithoutTerms,
  PROBLEM.returnChequeUndecided,
  PROBLEM.returnReductionMismatch,
  PROBLEM.obligationNotFound,
  PROBLEM.invoiceObligationNotFound,
  PROBLEM.obligationAmountExceeded,
  PROBLEM.obligationOfAnotherCustomer,
  PROBLEM.proformaSettledFromAnotherAccount,
  PROBLEM.invoiceSettledFromAnotherAccount,
  PROBLEM.returnDecisionNotFound,
  PROBLEM.settlementAlreadyUndone,
  PROBLEM.returnedForecastConverted,
  PROBLEM.openingObligationNotFound,
  PROBLEM.openingObligationAlreadyUndone,
]);

/** The page must read the account again, and the open dialog send nothing more. */
export function isReturnStale(error: unknown): boolean {
  const type = toProblemDetails(error)?.type;
  return type !== undefined && RETURN_STALE.has(type);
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
  [PROBLEM.invoiceReturnDecided]: INVOICE_RETURN_DECIDED,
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

/**
 * Finance area 7b's refusals of a link between pro-formas and of its removal, by problem `type`,
 * worded as the pinned contract words them for the API; «این پیش‌فاکتور» in an ending's is the one
 * chosen. A missing reason is the «دلیل» field's error; everything else the open dialog's alert.
 */
const LINK_MESSAGES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(ENDING_STALE.map((type) => [type, MESSAGES[type]])),
  [PROBLEM.proformaNotFound]: MESSAGES[PROBLEM.proformaNotFound],
  [PROBLEM.proformaChanged]: SETTLEMENT_MESSAGES[PROBLEM.proformaChanged],
  [PROBLEM.proformaNotLinkable]: 'برای پیش‌فاکتور باطل، مختومه یا بدون مشتری پیوند ثبت نمی شود.',
  [PROBLEM.proformaAlreadyLinked]: 'این پیش‌فاکتور پیوند دیگری دارد؛ ابتدا آن را حذف کنید.',
  [PROBLEM.linkedProformaNotFound]: 'پیش‌فاکتور قبلی یافت نشد.',
  [PROBLEM.linkedProformaOfAnotherCustomer]: 'پیش‌فاکتور قبلی برای مشتری دیگری است.',
  [PROBLEM.proformaStatusChanged]:
    'وضعیت پیش‌فاکتور انتخاب‌شده در این فاصله تغییر کرده است؛ دوباره ببینید.',
  [PROBLEM.proformaLinkCircular]: CANDIDATE_REFUSALS.circular,
  [PROBLEM.proformaAlreadyReplaced]: CANDIDATE_REFUSALS['already-replaced'],
  [PROBLEM.proformaVoid]: CANDIDATE_REFUSALS.void,
  [PROBLEM.proformaLinkNotFound]: 'این پیوند یافت نشد.',
  [PROBLEM.validationError]: 'اطلاعات واردشده کامل یا درست نیست.',
  [PROBLEM.salesDataUnavailable]: MESSAGES[PROBLEM.salesDataUnavailable],
};

export function linkRefusal(error: unknown): ProformaMoveRefusal {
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
  return alert(LINK_MESSAGES[problem.type] ?? SETTLEMENT_GENERIC);
}

const LINK_HOLDER_STALE: ReadonlySet<string> = new Set([
  PROBLEM.proformaNotFound,
  PROBLEM.proformaChanged,
  PROBLEM.proformaNotLinkable,
  PROBLEM.proformaAlreadyLinked,
  PROBLEM.proformaLinkNotFound,
]);

const LINK_TARGET_STALE: ReadonlySet<string> = new Set([
  PROBLEM.linkedProformaNotFound,
  PROBLEM.linkedProformaOfAnotherCustomer,
  PROBLEM.proformaStatusChanged,
  PROBLEM.proformaLinkCircular,
  PROBLEM.proformaAlreadyReplaced,
  PROBLEM.proformaVoid,
  ...ENDING_STALE,
]);

/**
 * Which side of a refused link is no longer as it was shown: the `proforma` itself, so the dialog can
 * send nothing more, or the chosen `target`, so it reads its choices again. `undefined` for a refusal
 * that can be put right or sent again.
 */
export function linkStaleness(error: unknown): 'proforma' | 'target' | undefined {
  const type = toProblemDetails(error)?.type ?? '';
  if (LINK_HOLDER_STALE.has(type)) {
    return 'proforma';
  }
  return LINK_TARGET_STALE.has(type) ? 'target' : undefined;
}
