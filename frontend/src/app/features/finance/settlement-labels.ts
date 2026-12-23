import {
  AppAmountKind,
  AppDueBasis,
  AppObligation,
  AppPaymentMethod,
  AppSettlementTerm,
  AppSettlementTerms,
} from '../../core/finance/proformas-gateway';
import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { invoiceName, invoiceNumberText } from './invoice-labels';

/**
 * Finance area 2's words (design `2026-12-21-finance-settlement-terms-design.md` §5; the pinned
 * contract's "Writing in the page"). The acceptance suite reads them verbatim — the terms, schedule
 * and obligations tables, the terms' facts and the dialogs' options — so a change here is a change of
 * that contract. Quantities are Persian digits, grouped; a delivery's number is an identifier, like
 * the server's own term titles («قسط 1»), so it keeps Latin digits.
 */
export const METHOD_LABELS: Readonly<Record<AppPaymentMethod, string>> = {
  cash: 'نقد/واریز',
  cheque: 'چک',
  credit: 'اعتبار حساب مشتری',
  goods: 'تسویه کالایی',
};

/** The methods in the order they are offered and written. */
export const METHOD_ORDER = Object.keys(METHOD_LABELS) as readonly AppPaymentMethod[];

export const PREPAYMENT = 'پیش‌پرداخت';
export const INSTALMENT = 'قسط';

export const AMOUNT_KIND_LABELS: Readonly<Record<AppAmountKind, string>> = {
  fixed: 'مبلغ ثابت',
  percentage: 'درصد',
  remainder: 'الباقی',
};

export const DUE_BASIS_LABELS: Readonly<Record<AppDueBasis, string>> = {
  date: 'تاریخ ثابت',
  'after-approval': 'پس از تأیید',
  'after-delivery': 'پس از تحویل',
  'after-invoice': 'پس از فاکتور تحویل',
};

/** The two dialogs' titles — their accessible names — and the page's buttons that open them. */
export const SETTLEMENT_DIALOG_TITLES = {
  terms: 'ویرایش شرایط تسویه',
  deliveries: 'ویرایش برنامه تحویل',
} as const;

/** What the page writes for a date not known yet — a term's due date, a delivery's date. */
export const UNKNOWN_DATE = 'نامشخص';

type OutReason = NonNullable<AppObligation['outReason']>;

const OUT_REASON_LABELS: Readonly<Record<Exclude<OutReason, 'converted'>, string>> = {
  'terms-changed': 'شرایط تسویه تغییر کرد',
  'delivery-date-changed': 'تاریخ تحویل تغییر کرد',
  'stepped-back': 'برگشت به در انتظار تأیید',
  voided: 'باطل',
  closed: 'مختومه',
  // Finance area 3: a conversion's firm obligation, and the forecast row an undo replaced.
  'conversion-undone': 'برگشت تبدیل',
  // Finance area 7: the forecast a return's decision had put back.
  'return-undone': 'برگشت تصمیم مرجوعی',
};

/** Why an obligation is out; a conversion's shrink names its invoice (area 3). */
function outReasonText(obligation: AppObligation, reason: OutReason): string {
  return reason === 'converted'
    ? `تبدیل به قطعی، فاکتور ${invoiceNumberText(obligation.outInvoice)}`
    : OUT_REASON_LABELS[reason];
}

/** «تحویل 1» — a delivery by its number, as the dialogs' options and groups name it. */
export function deliveryName(deliveryNumber: number): string {
  return `تحویل ${deliveryNumber}`;
}

/** Methods joined by «، », in `METHOD_ORDER` whatever order they come in. */
export function methodsText(methods: readonly AppPaymentMethod[]): string {
  return METHOD_ORDER.filter((method) => methods.includes(method))
    .map((method) => METHOD_LABELS[method])
    .join('، ');
}

/** «۵۰٬۰۰۰٬۰۰۰», «۳۰ درصد: ۴۹٬۷۷۶٬۰۰۰», «الباقی: ۱۱۶٬۱۴۴٬۰۰۰» — the kind, then what it resolves to. */
export function termAmountText(term: AppSettlementTerm): string {
  const resolved = formatPersianNumber(term.resolvedAmount);
  switch (term.amountKind) {
    case 'fixed':
      return resolved;
    case 'percentage':
      return `${formatPersianNumber(term.amount ?? 0)} درصد: ${resolved}`;
    case 'remainder':
      return `${AMOUNT_KIND_LABELS.remainder}: ${resolved}`;
  }
}

/** «۱۴۰۵/۰۹/۲۰», «۳ روز پس از تأیید», «۱۰ روز پس از تحویل 2», «۳۰ روز پس از فاکتور تحویل 1». */
export function termDueText(term: AppSettlementTerm): string {
  const days = formatPersianNumber(term.dueDays ?? 0);
  switch (term.dueBasis) {
    case 'date':
      return term.dueDate ? formatJalaliCalendarDate(term.dueDate) : UNKNOWN_DATE;
    case 'after-approval':
      return `${days} روز پس از تأیید`;
    case 'after-delivery':
      return `${days} روز پس از ${deliveryName(term.deliveryNumber ?? 0)}`;
    case 'after-invoice':
      return `${days} روز پس از فاکتور ${deliveryName(term.deliveryNumber ?? 0)}`;
  }
}

/** «وضعیت شرایط تسویه»: «کامل», «ناقص», or «ثبت نشده» while none were ever saved. */
export function termsStateText(terms: AppSettlementTerms | null): string {
  if (terms === null) {
    return 'ثبت نشده';
  }
  return terms.complete ? 'کامل' : 'ناقص';
}

/** «جمع شرایط تسویه (ریال)»: «۴۹٬۷۷۶٬۰۰۰ از ۱۶۵٬۹۲۰٬۰۰۰». */
export function termsSumText(terms: AppSettlementTerms): string {
  return `${formatPersianNumber(terms.total)} از ${formatPersianNumber(terms.finalAmount)}`;
}

export function obligationKindText(obligation: AppObligation): string {
  return obligation.kind === 'firm' ? 'قطعی' : 'پیش‌بینی';
}

/** «قسط 1 فاکتور 10347»: the term's title, then the invoice it came from — the API's own rule. */
export function obligationTitle({ termTitle, invoice }: AppObligation): string {
  return invoice === null ? termTitle : `${termTitle} فاکتور ${invoiceName(invoice)}`;
}

/** «فعال», or «خارج از محاسبه — <what took it out>». */
export function obligationStateText(obligation: AppObligation): string {
  if (obligation.state === 'active') {
    return 'فعال';
  }
  return obligation.outReason === null
    ? 'خارج از محاسبه'
    : `خارج از محاسبه — ${outReasonText(obligation, obligation.outReason)}`;
}
