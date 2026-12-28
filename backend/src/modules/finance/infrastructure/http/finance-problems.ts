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
  // Area 3 — invoice conversion.
  proformaInvoiceNotFound: {
    type: 'proforma-invoice-not-found',
    title: 'Proforma Invoice Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این فاکتور در نوسا از روی این پیش‌فاکتور صادر نشده است.',
  },
  invoiceAmountChanged: {
    type: 'invoice-amount-changed',
    title: 'Invoice Amount Changed',
    status: HttpStatus.CONFLICT,
    detail:
      'مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.',
  },
  proformaNotApproved: {
    type: 'proforma-not-approved',
    title: 'Proforma Not Approved',
    status: HttpStatus.CONFLICT,
    detail: 'این پیش‌فاکتور تأییدشده نیست.',
  },
  settlementTermsIncomplete: {
    type: 'settlement-terms-incomplete',
    title: 'Settlement Terms Incomplete',
    status: HttpStatus.CONFLICT,
    detail: 'شرایط تسویه این پیش‌فاکتور کامل نیست؛ ابتدا آن را کامل کنید.',
  },
  obligationsMismatch: {
    type: 'obligations-mismatch',
    title: 'Obligations Mismatch',
    status: HttpStatus.CONFLICT,
    detail:
      'مبلغ نهایی این پیش‌فاکتور در نوسا با تعهدات آن نمی خواند؛ ابتدا شرایط تسویه را دوباره ثبت کنید.',
  },
  invoiceAlreadyConverted: {
    type: 'invoice-already-converted',
    title: 'Invoice Already Converted',
    status: HttpStatus.CONFLICT,
    detail: 'این فاکتور قبلاً برای این پیش‌فاکتور تبدیل شده است.',
  },
  invoiceAmountZero: {
    type: 'invoice-amount-zero',
    title: 'Invoice Amount Zero',
    status: HttpStatus.CONFLICT,
    detail: 'مبلغ این فاکتور برای این پیش‌فاکتور صفر است.',
  },
  conversionFirmAmountZero: {
    type: 'conversion-firm-amount-zero',
    title: 'Conversion Firm Amount Zero',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ هر تعهد قطعی باید بیشتر از صفر باشد.',
  },
  conversionFirmTotalMismatch: {
    type: 'conversion-firm-total-mismatch',
    title: 'Conversion Firm Total Mismatch',
    status: HttpStatus.BAD_REQUEST,
    detail: 'جمع تعهدات قطعی باید با مبلغ قابل تبدیل برابر باشد.',
  },
  conversionForecastBelowZero: {
    type: 'conversion-forecast-below-zero',
    title: 'Conversion Forecast Below Zero',
    status: HttpStatus.BAD_REQUEST,
    detail: 'هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.',
  },
  conversionShrinkTotalMismatch: {
    type: 'conversion-shrink-total-mismatch',
    title: 'Conversion Shrink Total Mismatch',
    status: HttpStatus.BAD_REQUEST,
    detail: 'جمع کاهش پیش‌بینی ها باید با مبلغ قابل تبدیل برابر باشد.',
  },
  invoiceConversionNotFound: {
    type: 'invoice-conversion-not-found',
    title: 'Invoice Conversion Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این فاکتور برای این پیش‌فاکتور تبدیل نشده است.',
  },
  proformaHasConvertedInvoices: {
    type: 'proforma-has-converted-invoices',
    title: 'Proforma Has Converted Invoices',
    status: HttpStatus.CONFLICT,
    detail:
      'این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.',
  },
  settlementTermsLockedByConversion: {
    type: 'settlement-terms-locked-by-conversion',
    title: 'Settlement Terms Locked By Conversion',
    status: HttpStatus.CONFLICT,
    detail:
      'شرایط تسویه پیش‌فاکتوری که فاکتور تبدیل‌شده دارد تغییر نمی کند؛ ابتدا تبدیل‌ها را برگردانید.',
  },
  // Area 4: customer accounts, receipts and credit.
  customerAccountNotFound: {
    type: 'customer-account-not-found',
    title: 'Customer Account Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'حساب این مشتری یافت نشد.',
  },
  customerAccountChanged: {
    type: 'customer-account-changed',
    title: 'Customer Account Changed',
    status: HttpStatus.CONFLICT,
    detail: 'این حساب را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
  },
  receiptNotFound: {
    type: 'receipt-not-found',
    title: 'Receipt Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این دریافت در حساب این مشتری یافت نشد.',
  },
  receiptNotToSales: {
    type: 'receipt-not-to-sales',
    title: 'Receipt Not To Sales',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این دریافت به فروش تخصیص نیافته است.',
  },
  obligationNotFound: {
    type: 'obligation-not-found',
    title: 'Obligation Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این تعهد در این پیش‌فاکتور یافت نشد.',
  },
  // (Area 3b) the same problem of an invoice's own obligation.
  invoiceObligationNotFound: {
    type: 'obligation-not-found',
    title: 'Obligation Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این تعهد در این فاکتور یافت نشد.',
  },
  obligationOfAnotherCustomer: {
    type: 'obligation-of-another-customer',
    title: 'Obligation Of Another Customer',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این تعهد متعلق به مشتری دیگری است.',
  },
  obligationNotFirm: {
    type: 'obligation-not-firm',
    title: 'Obligation Not Firm',
    status: HttpStatus.BAD_REQUEST,
    detail: 'فقط تعهد قطعی فعال تسویه می شود.',
  },
  proformaSettledFromAnotherAccount: {
    type: 'proforma-settled-from-another-account',
    title: 'Proforma Settled From Another Account',
    status: HttpStatus.BAD_REQUEST,
    detail:
      'این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
  },
  invoiceSettledFromAnotherAccount: {
    type: 'invoice-settled-from-another-account',
    title: 'Invoice Settled From Another Account',
    status: HttpStatus.BAD_REQUEST,
    detail:
      'این فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.',
  },
  settlementAmountZero: {
    type: 'settlement-amount-zero',
    title: 'Settlement Amount Zero',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ باید بیشتر از صفر باشد.',
  },
  receiptAmountExceeded: {
    type: 'receipt-amount-exceeded',
    title: 'Receipt Amount Exceeded',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ بیش از مانده این دریافت است.',
  },
  obligationAmountExceeded: {
    type: 'obligation-amount-exceeded',
    title: 'Obligation Amount Exceeded',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ بیش از باقی‌مانده این تعهد است.',
  },
  creditBalanceExceeded: {
    type: 'credit-balance-exceeded',
    title: 'Credit Balance Exceeded',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ بیش از اعتبار حساب مشتری است.',
  },
  settlementNotFound: {
    type: 'settlement-not-found',
    title: 'Settlement Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این تسویه یافت نشد.',
  },
  settlementAlreadyUndone: {
    type: 'settlement-already-undone',
    title: 'Settlement Already Undone',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این تسویه قبلاً برگشته است.',
  },
  creditAlreadySpent: {
    type: 'credit-already-spent',
    title: 'Credit Already Spent',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.',
  },
  receiptHasSettlements: {
    type: 'receipt-has-settlements',
    title: 'Receipt Has Settlements',
    status: HttpStatus.BAD_REQUEST,
    detail:
      'از این دریافت تخصیص یا انتقال به اعتبار ثبت شده است؛ ابتدا آن را برگردانید.',
  },
  receiptAlreadySetAside: {
    type: 'receipt-already-set-aside',
    title: 'Receipt Already Set Aside',
    status: HttpStatus.CONFLICT,
    detail: 'این دریافت پیش‌تر کنار گذاشته شده است.',
  },
  receiptAlreadyToSales: {
    type: 'receipt-already-to-sales',
    title: 'Receipt Already To Sales',
    status: HttpStatus.CONFLICT,
    detail: 'این دریافت پیش‌تر به فروش تخصیص یافته است.',
  },
  // Area 5 (cheques): a bounced cheque.
  chequeBounced: {
    type: 'cheque-bounced',
    title: 'Cheque Bounced',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.',
  },
  chequeNotBounced: {
    type: 'cheque-not-bounced',
    title: 'Cheque Not Bounced',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این دریافت چک برگشتی نیست.',
  },
  bouncedChequeUnused: {
    type: 'bounced-cheque-unused',
    title: 'Bounced Cheque Unused',
    status: HttpStatus.BAD_REQUEST,
    detail: 'از این چک تخصیص یا انتقال به اعتباری فعال نیست.',
  },
  chequeAlreadyAwaiting: {
    type: 'cheque-already-awaiting',
    title: 'Cheque Already Awaiting',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این چک پیش‌تر در انتظار وصول ثبت شده است.',
  },
  creditBalanceNegative: {
    type: 'credit-balance-negative',
    title: 'Credit Balance Negative',
    status: HttpStatus.BAD_REQUEST,
    detail: 'با این مبلغ اعتبار حساب مشتری منفی می شود.',
  },
  obligationSettled: {
    type: 'obligation-settled',
    title: 'Obligation Settled',
    status: HttpStatus.CONFLICT,
    detail: 'این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
  },
  // Opening obligations — debts from before finance's start.
  openingObligationAmountZero: {
    type: 'opening-obligation-amount-zero',
    title: 'Opening Obligation Amount Zero',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.',
  },
  openingObligationNotFound: {
    type: 'opening-obligation-not-found',
    title: 'Opening Obligation Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این تعهد اولیه یافت نشد.',
  },
  openingObligationAlreadyUndone: {
    type: 'opening-obligation-already-undone',
    title: 'Opening Obligation Already Undone',
    status: HttpStatus.BAD_REQUEST,
    detail: 'این تعهد اولیه قبلاً برگشته است.',
  },
  // Area 3b — terms of invoices without a pro-forma.
  salesInvoiceNotFound: {
    type: 'sales-invoice-not-found',
    title: 'Sales Invoice Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.',
  },
  invoiceAgreementChanged: {
    type: 'invoice-agreement-changed',
    title: 'Invoice Agreement Changed',
    status: HttpStatus.CONFLICT,
    detail: 'شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.',
  },
  salesInvoiceAmountChanged: {
    type: 'sales-invoice-amount-changed',
    title: 'Sales Invoice Amount Changed',
    status: HttpStatus.CONFLICT,
    detail: 'مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.',
  },
  invoiceStillConverted: {
    type: 'invoice-still-converted',
    title: 'Invoice Still Converted',
    status: HttpStatus.CONFLICT,
    detail:
      'این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.',
  },
  invoiceHasOwnTerms: {
    type: 'invoice-has-own-terms',
    title: 'Invoice Has Own Terms',
    status: HttpStatus.CONFLICT,
    detail:
      'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.',
  },
  invoiceTermsMissing: {
    type: 'invoice-terms-missing',
    title: 'Invoice Terms Missing',
    status: HttpStatus.CONFLICT,
    detail: 'این فاکتور شرایط تسویه ندارد.',
  },
  invoiceTermDueBeforeInvoice: {
    type: 'invoice-term-due-before-invoice',
    title: 'Invoice Term Due Before Invoice',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.',
  },
  invoiceTermsTotalMismatch: {
    type: 'invoice-terms-total-mismatch',
    title: 'Invoice Terms Total Mismatch',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.',
  },
  // Area 6 (the sales plan).
  salesPlanRangeInvalid: {
    type: 'sales-plan-range-invalid',
    title: 'Sales Plan Range Invalid',
    status: HttpStatus.BAD_REQUEST,
    detail: 'پایان بازه نباید پیش از آغاز آن باشد.',
  },
  salesPlanRangeTooLong: {
    type: 'sales-plan-range-too-long',
    title: 'Sales Plan Range Too Long',
    status: HttpStatus.BAD_REQUEST,
    detail: 'بازه گزارش حداکثر 120 ماه یا 366 روز است.',
  },
  // Area 7 — sales returns.
  returnNotFound: {
    type: 'return-not-found',
    title: 'Return Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این مرجوعی یافت نشد.',
  },
  returnAmountChanged: {
    type: 'return-amount-changed',
    title: 'Return Amount Changed',
    status: HttpStatus.CONFLICT,
    detail: 'مبلغ این مرجوعی در نوسا تغییر کرده است؛ دوباره ببینید.',
  },
  returnAlreadyDecided: {
    type: 'return-already-decided',
    title: 'Return Already Decided',
    status: HttpStatus.CONFLICT,
    detail: 'این مرجوعی تعیین تکلیف شده است.',
  },
  returnBeforeStart: {
    type: 'return-before-start',
    title: 'Return Before Start',
    status: HttpStatus.BAD_REQUEST,
    detail:
      'فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.',
  },
  returnInvoiceNotConverted: {
    type: 'return-invoice-not-converted',
    title: 'Return Invoice Not Converted',
    status: HttpStatus.BAD_REQUEST,
    detail: 'ابتدا فاکتور را تبدیل کنید.',
  },
  returnInvoiceWithoutTerms: {
    type: 'return-invoice-without-terms',
    title: 'Return Invoice Without Terms',
    status: HttpStatus.BAD_REQUEST,
    detail: 'ابتدا شرایط تسویه فاکتور را ثبت کنید.',
  },
  returnChequeUndecided: {
    type: 'return-cheque-undecided',
    title: 'Return Cheque Undecided',
    status: HttpStatus.CONFLICT,
    detail: 'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.',
  },
  returnReductionMismatch: {
    type: 'return-reduction-mismatch',
    title: 'Return Reduction Mismatch',
    status: HttpStatus.BAD_REQUEST,
    // What the invoice still owes, or the return, in place of 14,000,000 (`returnReductionMismatchDetail`).
    detail: 'جمع کسر از تعهدات باید 14,000,000 ریال باشد.',
  },
  returnForecastAmountInvalid: {
    type: 'return-forecast-amount-invalid',
    title: 'Return Forecast Amount Invalid',
    status: HttpStatus.BAD_REQUEST,
    detail: 'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.',
  },
  returnForecastBeforeReturn: {
    type: 'return-forecast-before-return',
    title: 'Return Forecast Before Return',
    status: HttpStatus.BAD_REQUEST,
    detail: 'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.',
  },
  returnDecisionNotFound: {
    type: 'return-decision-not-found',
    title: 'Return Decision Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این تصمیم یافت نشد.',
  },
  returnedForecastConverted: {
    type: 'returned-forecast-converted',
    title: 'Returned Forecast Converted',
    status: HttpStatus.CONFLICT,
    detail:
      'پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن تبدیل را برگردانید.',
  },
  invoiceReturnDecided: {
    type: 'invoice-return-decided',
    title: 'Invoice Return Decided',
    status: HttpStatus.CONFLICT,
    detail:
      'برای این فاکتور مرجوعی تعیین تکلیف شده است؛ ابتدا آن تصمیم را برگردانید.',
  },
  // Area 7b: a paid pro-forma's void and close, and links between pro-formas.
  proformaHasUnconvertedInvoices: {
    type: 'proforma-has-unconverted-invoices',
    title: 'Proforma Has Unconverted Invoices',
    status: HttpStatus.CONFLICT,
    detail: 'ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.',
  },
  proformaChequeBounced: {
    type: 'proforma-cheque-bounced',
    title: 'Proforma Cheque Bounced',
    status: HttpStatus.CONFLICT,
    detail:
      'چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.',
  },
  proformaWithoutDetailCode: {
    type: 'proforma-without-detail-code',
    title: 'Proforma Without Detail Code',
    status: HttpStatus.CONFLICT,
    detail:
      'این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.',
  },
  proformaEndingChanged: {
    type: 'proforma-ending-changed',
    title: 'Proforma Ending Changed',
    status: HttpStatus.CONFLICT,
    detail:
      'دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.',
  },
  proformaReplaced: {
    type: 'proforma-replaced',
    title: 'Proforma Replaced',
    status: HttpStatus.CONFLICT,
    detail: 'این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.',
  },
  proformaNotLinkable: {
    type: 'proforma-not-linkable',
    title: 'Proforma Not Linkable',
    status: HttpStatus.CONFLICT,
    detail: 'برای پیش‌فاکتور باطل، مختومه یا بدون مشتری پیوند ثبت نمی شود.',
  },
  proformaAlreadyLinked: {
    type: 'proforma-already-linked',
    title: 'Proforma Already Linked',
    status: HttpStatus.CONFLICT,
    detail: 'این پیش‌فاکتور پیوند دیگری دارد؛ ابتدا آن را حذف کنید.',
  },
  linkedProformaNotFound: {
    type: 'linked-proforma-not-found',
    title: 'Linked Proforma Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'پیش‌فاکتور قبلی یافت نشد.',
  },
  linkedProformaOfAnotherCustomer: {
    type: 'linked-proforma-of-another-customer',
    title: 'Linked Proforma Of Another Customer',
    status: HttpStatus.CONFLICT,
    detail: 'پیش‌فاکتور قبلی برای مشتری دیگری است.',
  },
  proformaLinkCircular: {
    type: 'proforma-link-circular',
    title: 'Proforma Link Circular',
    status: HttpStatus.CONFLICT,
    detail: 'این دو پیش‌فاکتور از قبل به هم پیوند دارند.',
  },
  proformaAlreadyReplaced: {
    type: 'proforma-already-replaced',
    title: 'Proforma Already Replaced',
    status: HttpStatus.CONFLICT,
    detail: 'پیش‌فاکتور قبلی از پیش جایگزین شده است.',
  },
  proformaVoid: {
    type: 'proforma-void',
    title: 'Proforma Void',
    status: HttpStatus.CONFLICT,
    detail: 'برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.',
  },
  proformaLinkNotFound: {
    type: 'proforma-link-not-found',
    title: 'Proforma Link Not Found',
    status: HttpStatus.NOT_FOUND,
    detail: 'این پیوند یافت نشد.',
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

/** `return-reduction-mismatch`'s detail: the total the reductions must reach, in Rial. */
export function returnReductionMismatchDetail(required: bigint): string {
  return `جمع کسر از تعهدات باید ${required.toLocaleString('en-US')} ریال باشد.`;
}
