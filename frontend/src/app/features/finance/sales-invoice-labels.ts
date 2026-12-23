import {
  AppInvoiceDetail,
  AppInvoiceHistoryEntry,
  AppInvoiceObligation,
  AppInvoiceTermInput,
  AppInvoiceDueBasis,
  AppOpenProforma,
  AppSalesInvoice,
  AppSalesInvoiceFlag,
  AppSalesInvoiceStatus,
} from '../../core/finance/invoices-gateway';
import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { matchesSearch } from '../../core/i18n/search-normalizer';
import { FLAG_FIXES as PROFORMA_FLAG_FIXES, FLAG_LABELS } from './proforma-labels';
import { AMOUNT_KIND_LABELS, UNKNOWN_DATE } from './settlement-labels';

/**
 * Finance area 3b's words (design `2026-12-22-finance-invoices-without-proforma-design.md`): the
 * invoices no pro-forma stands behind, and their own settlement terms. Tests outside this project
 * read them verbatim, so a change here is a change of the pinned contract. Amounts are Persian
 * digits, grouped; an invoice's and a pro-forma's number and a detail code keep Latin digits.
 */
export const INVOICES_TITLE = 'فاکتورهای بدون پیش‌فاکتور';
export const INVOICE_SEARCH_LABEL = 'جستجوی شماره، مشتری یا کد تفصیلی';
export const NO_INVOICES = 'فاکتوری یافت نشد.';

export const SALES_INVOICE_STATUS_LABELS: Readonly<Record<AppSalesInvoiceStatus, string>> = {
  'without-terms': 'بدون شرایط تسویه',
  'with-terms': 'دارای شرایط تسویه',
};

/** The list's «وضعیت» filter: the invoices still to be entered (the default), the others, or all. */
export type SalesInvoiceFilter = AppSalesInvoiceStatus | 'all';

export const SALES_INVOICE_FILTER_CHOICES: readonly {
  readonly value: SalesInvoiceFilter;
  readonly label: string;
}[] = [
  { value: 'without-terms', label: SALES_INVOICE_STATUS_LABELS['without-terms'] },
  { value: 'with-terms', label: SALES_INVOICE_STATUS_LABELS['with-terms'] },
  { value: 'all', label: 'همه' },
];

/** Each flag by the same words a pro-forma's has. */
export const SALES_INVOICE_FLAG_LABELS: Readonly<Record<AppSalesInvoiceFlag, string>> = {
  'invoice-mismatch': FLAG_LABELS['invoice-mismatch'],
  'customer-mismatch': FLAG_LABELS['customer-mismatch'],
  'no-detail-code': FLAG_LABELS['no-detail-code'],
  'bounced-cheque': FLAG_LABELS['bounced-cheque'],
  'bounced-cheque-awaiting': FLAG_LABELS['bounced-cheque-awaiting'],
  'undecided-return': FLAG_LABELS['undecided-return'],
  'return-mismatch': FLAG_LABELS['return-mismatch'],
};

const FLAG_FIXES: Readonly<Record<Exclude<AppSalesInvoiceFlag, 'invoice-mismatch'>, string>> = {
  'customer-mismatch':
    'این فاکتور از حساب مشتری دیگری تسویه شده است؛ آن تسویه‌ها را در «حساب‌های مشتریان» برگردانید.',
  'no-detail-code': 'حساب تفصیلی مشتری در نوسا تعریف شود؛ بدون آن تعهدات فاکتور تسویه نمی‌شود.',
  'bounced-cheque':
    'چکی که از آن تسویه شده برگشت خورده است؛ در «حساب مشتری» آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
  'bounced-cheque-awaiting':
    'چک برگشتی در انتظار وصول است؛ اگر وصول نمی‌شود در «حساب مشتری» آن را به پرداخت‌نشده برگردانید.',
  'undecided-return': PROFORMA_FLAG_FIXES['undecided-return'],
  'return-mismatch': PROFORMA_FLAG_FIXES['return-mismatch'],
};

/**
 * The accounts that paid an invoice, other than its customer's own: where those payments are undone.
 * Once each, in the obligations' order; all of them once Nosa names no customer.
 */
export function otherPayingAccounts(
  invoice: Pick<AppInvoiceDetail, 'customer' | 'obligations'>,
): readonly string[] {
  const codes = invoice.obligations.flatMap(({ settlements }) =>
    settlements.map(({ accountDetailCode }) => accountDetailCode),
  );
  return [...new Set(codes)].filter((code) => code !== invoice.customer?.detailCode);
}

/** How a flag is fixed. Terms of an invoice with nothing left to settle can only be removed. */
export function invoiceFlagFix(
  flag: AppSalesInvoiceFlag,
  invoice: Pick<AppSalesInvoice, 'inNosa' | 'amount'>,
): string {
  if (flag !== 'invoice-mismatch') {
    return FLAG_FIXES[flag];
  }
  return invoice.inNosa && (invoice.amount ?? 0) > 0
    ? 'شرایط تسویه با فاکتور نوسا نمی‌خواند؛ آن را با مبلغ و تاریخ تازه دوباره ثبت کنید یا حذف کنید.'
    : 'این فاکتور دیگر در نوسا بخشی بدون پیش‌فاکتور ندارد یا در آن یافت نمی‌شود؛ شرایط تسویه آن را حذف کنید.';
}

/** The page's buttons and, word for word, the titles of the dialogs they open. */
export const INVOICE_DIALOG_TITLES = {
  register: 'ثبت شرایط تسویه',
  edit: 'ویرایش شرایط تسویه',
  remove: 'حذف شرایط تسویه',
} as const;

export const INVOICE_HISTORY_LABELS: Readonly<Record<AppInvoiceHistoryEntry['action'], string>> = {
  'register-terms': 'ثبت شرایط تسویه',
  'change-terms': 'تغییر شرایط تسویه',
  'remove-terms': 'حذف شرایط تسویه',
};

export const INVOICE_OBLIGATION_STATE_LABELS: Readonly<
  Record<AppInvoiceObligation['state'], string>
> = { active: 'فعال', out: 'خارج از محاسبه' };

/** An invoice's term has no delivery to follow, so its bases are named apart from a pro-forma's. */
export const INVOICE_DUE_BASIS_LABELS: Readonly<Record<AppInvoiceDueBasis, string>> = {
  date: 'تاریخ مشخص',
  'after-invoice': 'پس از فاکتور',
};

const LOCKED_BY_PAYMENT =
  'بخشی از تعهدات این فاکتور تسویه شده است؛ برای تغییر یا حذف شرایط، ابتدا تخصیص‌های آن را در حساب مشتری برگردانید.';
const LOCKED_BY_RETURN =
  'برای این فاکتور مرجوعی تعیین تکلیف شده است؛ برای تغییر یا حذف شرایط، ابتدا آن تصمیم را در حساب مشتری برگردانید.';

/**
 * Why terms in force can be neither edited nor removed: something paid them, a return of the
 * invoice's own part is decided (area 7), or both.
 */
export function termsLockedText({
  obligations,
  returns,
}: Pick<AppInvoiceDetail, 'obligations' | 'returns'>): string {
  const returned = returns.some((part) => part.status === 'decided' && part.proforma === null);
  const paid = obligations.some(({ settlements }) =>
    settlements.some(({ kind }) => kind !== 'return'),
  );
  if (!returned) {
    return LOCKED_BY_PAYMENT;
  }
  return paid ? `${LOCKED_BY_PAYMENT} ${LOCKED_BY_RETURN}` : LOCKED_BY_RETURN;
}

/** «فاکتور 10800», by its reference once Nosa no longer holds it. */
export function salesInvoiceTitle(invoice: Pick<AppSalesInvoice, 'number' | 'reference'>): string {
  return `فاکتور ${invoice.number ?? invoice.reference}`;
}

/** «فاکتور 10800 · پناهنده» — which invoice, and whose, both dialogs are about. */
export function salesInvoiceSubtitle(invoice: AppSalesInvoice): string {
  const customer = invoice.customer?.name ?? invoice.customer?.detailCode;
  return customer ? `${salesInvoiceTitle(invoice)} · ${customer}` : salesInvoiceTitle(invoice);
}

/** «۲ فاکتور بدون شرایط تسویه، به مبلغ ۶۰٬۰۰۰٬۰۰۰ ریال». */
export function invoicesSummary(invoices: readonly AppSalesInvoice[]): string {
  const waiting = invoices.filter((invoice) => invoice.status === 'without-terms');
  const amount = waiting.reduce((sum, invoice) => sum + (invoice.amount ?? 0), 0);
  return `${formatPersianNumber(waiting.length)} فاکتور بدون شرایط تسویه، به مبلغ ${formatPersianNumber(amount)} ریال`;
}

/** By number (or reference), customer or detail code only — never an amount or a warning. */
export function matchesInvoice(invoice: AppSalesInvoice, query: string): boolean {
  return [
    invoice.number ?? invoice.reference,
    invoice.customer?.name,
    invoice.customer?.detailCode,
  ].some((text) => !!text && matchesSearch(text, query));
}

/** «۵٬۰۰۰٬۰۰۰», «۴۰ درصد», «الباقی» — what each comes to is its obligation's amount. */
export function invoiceTermAmountText(
  term: Pick<AppInvoiceTermInput, 'amountKind' | 'amount'>,
): string {
  const amount = formatPersianNumber(term.amount ?? 0);
  switch (term.amountKind) {
    case 'fixed':
      return amount;
    case 'percentage':
      return `${amount} درصد`;
    case 'remainder':
      return AMOUNT_KIND_LABELS.remainder;
  }
}

/** «۱۴۰۵/۱۲/۰۳» or «۳۰ روز پس از فاکتور». */
export function invoiceTermDueText(
  term: Pick<AppInvoiceTermInput, 'dueBasis' | 'dueDate' | 'dueDays'>,
): string {
  if (term.dueBasis === 'after-invoice') {
    return `${formatPersianNumber(term.dueDays ?? 0)} روز پس از فاکتور`;
  }
  return term.dueDate === null ? UNKNOWN_DATE : formatJalaliCalendarDate(term.dueDate);
}

/** The design's §5.5 warning: this sale may already be counted through one of these pro-formas. */
export function openProformasWarning(proformas: readonly AppOpenProforma[]): string {
  const names = proformas
    .map(({ proformaNumber, amount }) => `${proformaNumber} (${formatPersianNumber(amount)} ریال)`)
    .join('، ');
  return `این مشتری پیش‌فاکتوری دارد که هنوز کامل فاکتور نشده است: ${names}. اگر این فاکتور بابت آن است، ابتدا ارتباط آن‌ها را در نوسا درست کنید تا فروش دو بار حساب نشود.`;
}
