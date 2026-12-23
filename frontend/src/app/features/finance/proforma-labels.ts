import {
  AppProformaFlag,
  AppProformaMove,
  AppProformaHistoryKind,
  AppProformaMoveKind,
  AppProformaStatus,
} from '../../core/finance/proformas-gateway';
import { proformaName } from './link-labels';
import { decideReturnTitle, RETURN_FLAG_LABELS, undoReturnTitle } from './return-labels';

/**
 * Finance area 1's words (design `2026-12-20-finance-proforma-status-design.md` §5.2, §5.3; the
 * pinned contract in its plan). The acceptance suite reads every one of them verbatim — the list's
 * «وضعیت» and «هشدار» cells, the page's facts, move buttons, warnings and history — so a change here
 * is a change of that contract. «تأیید» is written with the hamza, as the finance Gherkin writes it
 * (the daily-BOM review's older «تایید» is a different vocabulary).
 */
export const STATUS_LABELS: Readonly<Record<AppProformaStatus, string>> = {
  awaiting: 'در انتظار تأیید',
  approved: 'تأییدشده',
  void: 'باطل',
  closed: 'مختومه',
};

export const FLAG_LABELS: Readonly<Record<AppProformaFlag, string>> = {
  'expires-soon': 'نزدیک به پایان اعتبار',
  expired: 'منقضی',
  'no-validity-date': 'اطلاعات ناقص: تاریخ اعتبار ثبت نشده',
  'no-detail-code': 'مشتری بدون کد تفصیلی',
  // Finance area 2 (design §5.4), only while approved.
  'incomplete-terms': 'شرایط تسویه ناقص',
  'obligations-mismatch': 'مغایرت مبلغ با تعهدات',
  // Finance area 3 (design §5.5), in any status.
  'invoice-to-convert': 'فاکتور تبدیل‌نشده',
  'invoice-mismatch': 'مغایرت فاکتور',
  // Finance area 4 (design §5.6), in any status.
  'customer-mismatch': 'مغایرت مشتری',
  // Finance area 5 (design §5.3), in any status.
  'bounced-cheque': 'چک برگشتی',
  'bounced-cheque-awaiting': 'چک برگشتی در انتظار وصول',
  // Finance area 7 (design §5.5), in any status.
  'undecided-return': RETURN_FLAG_LABELS['undecided-return'],
  'return-mismatch': RETURN_FLAG_LABELS['return-mismatch'],
};

/**
 * How each flag is fixed. Area 1's four are fixed in Nosa (Cablan only reads it); area 2's two in
 * Cablan, on this very page, through «ویرایش شرایط تسویه»; area 3's two in its «فاکتورها» section;
 * area 4's, area 5's and area 7's on the customer account that holds the settlements and the returns.
 */
export const FLAG_FIXES: Readonly<Record<AppProformaFlag, string>> = {
  'expires-soon': 'برای تمدید اعتبار، پیش‌فاکتور جدید با تاریخ اعتبار تازه در نوسا صادر شود',
  expired: 'برای تمدید اعتبار، پیش‌فاکتور جدید با تاریخ اعتبار تازه در نوسا صادر شود',
  'no-validity-date': 'پیش‌فاکتور جدید با تاریخ اعتبار در نوسا صادر شود',
  'no-detail-code': 'حساب تفصیلی مشتری در نوسا تعریف شود',
  'incomplete-terms': 'شرایط تسویه را کامل کنید.',
  'obligations-mismatch': 'شرایط تسویه را با مبلغ تازه دوباره ثبت کنید.',
  'invoice-to-convert': 'فاکتور را در بخش «فاکتورها» به تعهد قطعی تبدیل کنید.',
  'invoice-mismatch':
    'تبدیل فاکتور مغایر را در بخش «فاکتورها» برگردانید و در صورت نیاز دوباره تبدیل کنید.',
  'customer-mismatch':
    'این پیش‌فاکتور از حساب مشتری دیگری تسویه شده است؛ آن تسویه‌ها را در «حساب‌های مشتریان» برگردانید.',
  'bounced-cheque':
    'چکی که از آن تسویه شده برگشت خورده است؛ در «حساب مشتری» آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
  'bounced-cheque-awaiting':
    'چک برگشتی در انتظار وصول است؛ اگر وصول نمی‌شود در «حساب مشتری» آن را به پرداخت‌نشده برگردانید.',
  'undecided-return': 'مرجوعی را در «حساب مشتری» تعیین تکلیف کنید.',
  'return-mismatch':
    'تصمیم مرجوعی را در «حساب مشتری» برگردانید و در صورت نیاز دوباره تعیین تکلیف کنید.',
};

/** Each move's button on the page, and its name in the history's «تغییر» column. */
export const MOVE_LABELS: Readonly<Record<AppProformaMoveKind, string>> = {
  approve: 'تأیید',
  'step-back': 'برگشت به در انتظار تأیید',
  void: 'ابطال',
  close: 'مختومه کردن',
  reopen: 'بازگشایی',
};

/**
 * The history's «تغییر» column: each move by its button's name, (area 2) each save of the terms or
 * the schedule — «ثبت» when there were none before, else «تغییر» — (area 3) an invoice's conversion
 * or its undo, which `historyEntryLabel` follows with the invoice, and (area 7) a return's decision or
 * its undo, which it names with the return, and (area 7b) a link made or removed, with the other
 * pro-forma.
 */
export const HISTORY_LABELS: Readonly<
  Record<Exclude<AppProformaHistoryKind, 'decide-return' | 'undo-return'>, string>
> = {
  ...MOVE_LABELS,
  'register-terms': 'ثبت شرایط تسویه',
  'change-terms': 'تغییر شرایط تسویه',
  'register-deliveries': 'ثبت برنامه تحویل',
  'change-deliveries': 'تغییر برنامه تحویل',
  'convert-invoice': 'تبدیل فاکتور',
  'undo-conversion': 'برگشت تبدیل فاکتور',
  'link-replacement': 'ثبت جایگزینی',
  'link-add-on': 'ثبت الحاقیه',
  'remove-link': 'حذف پیوند',
};

/**
 * One history entry's «تغییر»: its kind, then — for a conversion or its undo — the invoice, by
 * number or (Nosa no longer holding it) by reference: «تبدیل فاکتور 10347»; a return's as on the
 * customer's account, «تعیین تکلیف مرجوعی 7811 فاکتور 10347»; a link's by the other pro-forma, «ثبت
 * جایگزینی پیش‌فاکتور 1405090801», as is the void or close it made, «ابطال با جایگزینی …».
 */
export function historyEntryLabel(
  entry: Pick<AppProformaMove, 'move' | 'invoice' | 'salesReturn' | 'linkedProforma'>,
): string {
  if (entry.move === 'decide-return') {
    return decideReturnTitle(entry.salesReturn);
  }
  if (entry.move === 'undo-return') {
    return undoReturnTitle(entry.salesReturn);
  }
  const label = HISTORY_LABELS[entry.move];
  if (entry.linkedProforma !== null) {
    const byReplacement = entry.move === 'void' || entry.move === 'close';
    return `${label}${byReplacement ? ' با جایگزینی' : ''} پیش‌فاکتور ${proformaName(entry.linkedProforma)}`;
  }
  return entry.invoice === null
    ? label
    : `${label} ${entry.invoice.number ?? entry.invoice.reference}`;
}

/** Each move's dialog title — its accessible name — and the audit log's name for the same event. */
export const MOVE_TITLES: Readonly<Record<AppProformaMoveKind, string>> = {
  approve: 'تأیید پیش‌فاکتور',
  'step-back': 'برگشت پیش‌فاکتور به در انتظار تأیید',
  void: 'ابطال پیش‌فاکتور',
  close: 'مختومه کردن پیش‌فاکتور',
  reopen: 'بازگشایی پیش‌فاکتور',
};

/** The list's «وضعیت» filter: «باز» (awaiting and approved, the default), «همه», or one status. */
export type ProformaStatusFilter = 'open' | 'all' | AppProformaStatus;

export const STATUS_FILTER_CHOICES: readonly {
  readonly value: ProformaStatusFilter;
  readonly label: string;
}[] = [
  { value: 'open', label: 'باز' },
  { value: 'all', label: 'همه' },
  { value: 'awaiting', label: STATUS_LABELS.awaiting },
  { value: 'approved', label: STATUS_LABELS.approved },
  { value: 'void', label: STATUS_LABELS.void },
  { value: 'closed', label: STATUS_LABELS.closed },
];

/** Whether a pro-forma of this status is listed under the chosen filter. */
export function admitsStatus(filter: ProformaStatusFilter, status: AppProformaStatus): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'open':
      return status === 'awaiting' || status === 'approved';
    default:
      return status === filter;
  }
}
