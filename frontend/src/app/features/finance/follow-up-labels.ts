import { AppFollowUp, AppFollowUpKind } from '../../core/finance/follow-ups-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ACCOUNT_FLAG_LABELS } from './account-labels';
import { DECISION_KIND_LABELS, rialsOrNone } from './sales-plan-labels';

/**
 * Finance area 8's follow-ups in words (design `2026-12-22-finance-follow-up-design.md`; the pinned
 * contract in its plan), read verbatim by whoever locates them. A kind the sales cash plan or the
 * customer's account names too is named by the same constant.
 */
const LABELS: Readonly<Record<AppFollowUpKind, string>> = {
  ...DECISION_KIND_LABELS,
  'unallocated-receipt': ACCOUNT_FLAG_LABELS['unallocated-receipt'],
  'return-before-start': ACCOUNT_FLAG_LABELS['return-before-start'],
  'invoice-to-convert': 'فاکتور تبدیل‌نشده',
  'invoice-without-terms': 'فاکتور بدون شرایط تسویه',
  'expired-proforma': 'پیش‌فاکتور منقضی',
  'expiring-proforma': 'پیش‌فاکتور نزدیک به پایان اعتبار',
  'no-detail-code': 'مشتری بدون کد تفصیلی',
  'no-validity-date': 'تاریخ اعتبار ثبت‌نشده',
};

/** How each kind is closed, the most pressing kind first. */
const CLOSINGS: Readonly<Record<AppFollowUpKind, string>> = {
  'bounced-cheque': 'در حساب مشتری آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
  'overdue-firm': 'با ثبت و تخصیص دریافت در حساب مشتری بسته می شود.',
  'overdue-forecast':
    'فاکتور آن را تبدیل کنید، تاریخ تحویل را تغییر دهید یا پیش‌فاکتور را مختومه کنید.',
  'proforma-mismatch': 'هشدارهای صفحه پیش‌فاکتور راه رفع آن را می گوید.',
  'sales-invoice-mismatch': 'شرایط تسویه فاکتور را دوباره ثبت یا حذف کنید.',
  'receipt-mismatch': 'تسویه‌های این دریافت را در حساب مشتری بررسی کنید و برگردانید.',
  'cheque-mismatch': 'سند را در نوسا اصلاح کنید.',
  'return-mismatch': 'تصمیم مرجوعی را در حساب مشتری برگردانید و دوباره تصمیم بگیرید.',
  'proforma-missing': 'سند را در نوسا پیگیری کنید.',
  'undecided-return': 'در حساب مشتری آن را تعیین تکلیف کنید.',
  'invoice-to-convert': 'در صفحه پیش‌فاکتور، فاکتور را به تعهد قطعی تبدیل کنید.',
  'incomplete-terms': 'شرایط تسویه پیش‌فاکتور را کامل کنید.',
  'invoice-without-terms': 'شرایط تسویه فاکتور را ثبت کنید.',
  'unallocated-receipt': 'در حساب مشتری تخصیص دهید، به اعتبار ببرید یا از فرآیند فروش خارج کنید.',
  'expired-proforma': 'پیش‌فاکتور تازه صادر و جایگزین کنید، یا این یکی را باطل کنید.',
  'expiring-proforma': 'تأیید مشتری را بگیرید، یا پیش‌فاکتور تازه صادر کنید.',
  'bounced-cheque-awaiting':
    'پس از وصول خودبه‌خود بسته می شود؛ اگر وصول نمی شود آن را به پرداخت‌نشده برگردانید.',
  'no-detail-code': 'حساب تفصیلی مشتری را در نوسا تعریف کنید.',
  'no-validity-date': 'پیش‌فاکتور تازه با تاریخ اعتبار در نوسا صادر کنید.',
  'return-before-start': 'هنوز در کابلان قابل تعیین تکلیف نیست.',
};

export const FOLLOW_UP_KINDS = Object.keys(CLOSINGS) as readonly AppFollowUpKind[];

export const NO_FOLLOW_UPS = 'موردی برای پیگیری نیست.';

export function followUpKindLabel(kind: AppFollowUpKind): string {
  return LABELS[kind];
}

export function followUpClosing(kind: AppFollowUpKind): string {
  return CLOSINGS[kind];
}

/** What the page is narrowed to; `''` is all of them. */
export interface FollowUpFilter {
  readonly customer: string;
  readonly kind: AppFollowUpKind | '';
}

export interface FollowUpGroup {
  readonly kind: AppFollowUpKind;
  /** «چک برگشتی: ۱ مورد، ۸٬۰۰۰٬۰۰۰ ریال»; «—» in place of an amount of nothing. */
  readonly title: string;
  readonly items: readonly AppFollowUp[];
}

/** What the filter lets through, a group per kind present, both in the answer's order. */
export function followUpGroups(
  items: readonly AppFollowUp[],
  { customer, kind }: FollowUpFilter,
): readonly FollowUpGroup[] {
  const groups = new Map<AppFollowUpKind, AppFollowUp[]>();
  for (const item of items) {
    if (
      (kind === '' || item.kind === kind) &&
      (customer === '' || item.customer?.detailCode === customer)
    ) {
      groups.set(item.kind, [...(groups.get(item.kind) ?? []), item]);
    }
  }
  return [...groups].map(([of, grouped]) => ({
    kind: of,
    title: groupTitle(of, grouped),
    items: grouped,
  }));
}

/** The address's filter; what it names that is not here counts as absent. */
export function followUpFilterFrom(
  address: { readonly customer?: string; readonly kind?: string },
  items: readonly AppFollowUp[],
): FollowUpFilter {
  return {
    customer: items.some((item) => item.customer?.detailCode === address.customer)
      ? (address.customer ?? '')
      : '',
    kind: FOLLOW_UP_KINDS.find((kind) => kind === address.kind) ?? '',
  };
}

/** «۶ مورد در ۵ گروه»: what a choice of filters leaves, for who does not see the groups change. */
export function followUpSummary(groups: readonly FollowUpGroup[]): string {
  const count = groups.reduce((sum, { items }) => sum + items.length, 0);
  const items = `${formatPersianNumber(count)} مورد`;
  return groups.length === 0 ? items : `${items} در ${formatPersianNumber(groups.length)} گروه`;
}

function groupTitle(kind: AppFollowUpKind, items: readonly AppFollowUp[]): string {
  const total = items.reduce((sum, { amount }) => sum + amount, 0);
  return `${LABELS[kind]}: ${formatPersianNumber(items.length)} مورد، ${rialsOrNone(total)}`;
}
