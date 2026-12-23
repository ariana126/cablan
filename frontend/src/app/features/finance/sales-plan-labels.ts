import { HttpErrorResponse } from '@angular/common/http';

import { formatJalaliCalendarDate, fromIsoCalendarDate } from '../../core/date/calendar-date';
import { JalaliMonth } from '../../core/date/jalali-month';
import {
  AppInvoicesWithoutTerms,
  AppSalesPlanColumn,
  AppSalesPlanCustomer,
  AppSalesPlanDecision,
  AppSalesPlanDecisionKind,
  AppSalesPlanPeriod,
  AppSalesPlanRecord,
  AppSalesPlanWaiting,
} from '../../core/finance/sales-plan-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ACCOUNT_FLAG_LABELS } from './account-labels';
import { FLAG_LABELS } from './proforma-labels';

/**
 * Finance area 6's words (design `2026-12-22-finance-sales-cash-plan-design.md`; the pinned contract
 * in its plan): the columns, the kinds of decision, the figures' names and the page's sentences, read
 * verbatim by whoever locates them. Amounts and counts are Persian digits, grouped; identifiers keep
 * Latin digits.
 */

/** What a cell with nothing in it says on this page: no amount, no due date, no cheque. */
export const NO_FIGURE = '—';

/** The columns whose figures open, in the table's order. */
export const SALES_PLAN_COLUMNS: readonly AppSalesPlanColumn[] = [
  'received',
  'cheques',
  'firm',
  'forecast',
];

export const SALES_PLAN_COLUMN_LABELS: Readonly<Record<AppSalesPlanColumn, string>> = {
  received: 'وصول‌شده',
  cheques: 'چک‌های دریافتی',
  firm: 'تعهد قطعی',
  forecast: 'تعهد پیش‌بینی',
};

/** In the order the kinds are listed and totalled. */
export const DECISION_KIND_LABELS: Readonly<Record<AppSalesPlanDecisionKind, string>> = {
  'overdue-firm': 'تعهد قطعی سررسیدگذشته',
  'overdue-forecast': 'پیش‌بینی سررسیدگذشته',
  'bounced-cheque': ACCOUNT_FLAG_LABELS['bounced-cheque'],
  'bounced-cheque-awaiting': ACCOUNT_FLAG_LABELS['bounced-cheque-awaiting'],
  'cheque-mismatch': ACCOUNT_FLAG_LABELS['cheque-mismatch'],
  'receipt-mismatch': ACCOUNT_FLAG_LABELS['receipt-mismatch'],
  'proforma-mismatch': 'مغایرت پیش‌فاکتور',
  'proforma-missing': 'پیش‌فاکتور یافت نشد',
  'incomplete-terms': 'شرایط تسویه ناقص',
  'sales-invoice-mismatch': FLAG_LABELS['invoice-mismatch'],
  'undecided-return': FLAG_LABELS['undecided-return'],
  'return-mismatch': FLAG_LABELS['return-mismatch'],
};

export const NO_DECISIONS = 'موردی برای تعیین تکلیف نیست.';

/** Why a receipt and the obligation it will pay are both in the plan until it is allocated. */
export const WAITING_EXPLANATION =
  'این مبلغ پیش‌تر دریافت شده یا بابت مرجوعی به اعتبار مشتری آمده، ولی هنوز تعهدی را تسویه نکرده است. تا وقتی تخصیص نیابد، تعهد مربوط به آن هم در تراز می‌ماند.';

/** What the plan cannot tell apart yet. */
export const GOODS_SETTLEMENT_NOTE =
  'تسویه با کالا (مانند مس) هنوز از وصول نقدی جدا نشده و واریزی‌های بدون مشتری در این گزارش نیست.';

/** «دی ۱۴۰۵» by month, «۱۴۰۵/۱۱/۰۲» by day: the period starting on this ISO date. */
export function periodLabel(by: AppSalesPlanPeriod, from: string): string {
  const firstDay = by === 'month' ? fromIsoCalendarDate(from) : null;
  return firstDay === null
    ? formatJalaliCalendarDate(from)
    : JalaliMonth.containing(firstDay).title;
}

export function figureText(amount: number): string {
  return amount === 0 ? NO_FIGURE : formatPersianNumber(amount);
}

/** «۷٬۰۰۰٬۰۰۰ ریال», «—» for nothing (finance area 8). */
export function rialsOrNone(amount: number): string {
  return amount === 0 ? NO_FIGURE : rials(amount);
}

function rials(amount: number): string {
  return `${formatPersianNumber(amount)} ریال`;
}

/** A figure's button: «چک‌های دریافتی بهمن ۱۴۰۵: ۸٬۰۰۰٬۰۰۰ ریال». */
export function figureName(column: AppSalesPlanColumn, period: string, amount: number): string {
  return `${SALES_PLAN_COLUMN_LABELS[column]} ${period}: ${rials(amount)}`;
}

/** The dialog it opens: «چک‌های دریافتی · بهمن ۱۴۰۵». */
export function figureTitle(column: AppSalesPlanColumn, period: string): string {
  return `${SALES_PLAN_COLUMN_LABELS[column]} · ${period}`;
}

/** «۲ مورد، جمع ۲۵٬۰۰۰٬۰۰۰ ریال» — what a figure's records come to. */
export function entriesTotal(entries: readonly { readonly amount: number }[]): string {
  return `${formatPersianNumber(entries.length)} مورد، جمع ${rials(sumOf(entries))}`;
}

/** «تعهد قطعی سررسیدگذشته: ۲ مورد، ۳۱٬۰۰۰٬۰۰۰ ریال», one line per kind present. */
export function decisionTotals(decisions: readonly AppSalesPlanDecision[]): string[] {
  return (Object.keys(DECISION_KIND_LABELS) as AppSalesPlanDecisionKind[])
    .map((kind) => ({ kind, items: decisions.filter((decision) => decision.kind === kind) }))
    .filter(({ items }) => items.length > 0)
    .map(
      ({ kind, items }) =>
        `${DECISION_KIND_LABELS[kind]}: ${formatPersianNumber(items.length)} مورد، ${rials(sumOf(items))}`,
    );
}

/** The code stands in for a name Nosa lacks; a pro-forma may have no customer at all. */
export function planCustomerText(customer: AppSalesPlanCustomer | null): string {
  return customer === null ? 'نامشخص' : (customer.name ?? customer.detailCode);
}

/** Where a record is followed up: its pro-forma or its invoice, else its customer's account, else nowhere. */
export function recordLink({
  proformaReference,
  invoiceReference,
  customer,
}: Pick<AppSalesPlanRecord, 'proformaReference' | 'invoiceReference' | 'customer'>):
  readonly string[] | null {
  if (proformaReference !== null) {
    return ['/finance/proformas', proformaReference];
  }
  if (invoiceReference !== null) {
    return ['/finance/invoices', invoiceReference];
  }
  return customer === null ? null : ['/finance/customer-accounts', customer.detailCode];
}

/** «تخصیص‌نیافته: … ریال», «اعتبار مصرف‌نشده: … ریال». */
export function waitingTexts({ unallocated, credit }: AppSalesPlanWaiting): string[] {
  return [`تخصیص‌نیافته: ${rials(unallocated)}`, `اعتبار مصرف‌نشده: ${rials(credit)}`];
}

/** The notice's sentence in two: the invoices, which link to their list, and what they lack. */
export function invoicesWithoutTermsTexts({ count, amount }: AppInvoicesWithoutTerms): {
  readonly invoices: string;
  readonly missing: string;
} {
  return {
    invoices: `${formatPersianNumber(count)} فاکتور به مبلغ ${rials(amount)}`,
    missing: 'شرایط تسویه ندارد و در تعهد قطعی نیامده است.',
  };
}

export function dataUntilText(dataUntil: string): string {
  return `داده‌های تراز تا ${formatJalaliCalendarDate(dataUntil)} ادامه دارد.`;
}

/** Why the API refused the range; `null` for any other failure. */
export function rangeRefusal(error: unknown): string | null {
  const type = error instanceof HttpErrorResponse ? toProblemDetails(error)?.type : undefined;
  switch (type) {
    case PROBLEM.salesPlanRangeInvalid:
      return 'پایان بازه نباید پیش از آغاز آن باشد.';
    case PROBLEM.salesPlanRangeTooLong:
      return 'بازه گزارش حداکثر 120 ماه یا 366 روز است.';
    default:
      return null;
  }
}

function sumOf(items: readonly { readonly amount: number }[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0);
}
