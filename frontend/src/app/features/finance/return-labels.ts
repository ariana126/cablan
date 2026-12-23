import {
  AppReturnBlock,
  AppReturnDocument,
  AppReturnFlag,
  AppReturnPart,
  AppReturnStatus,
} from '../../core/finance/return-part';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { invoiceName, invoiceNumberText } from './invoice-labels';

/**
 * Finance area 7's words (design `2026-12-22-finance-sales-returns-design.md` §5; the pinned contract
 * in its plan): a sales return's flags, statuses, the reasons it can't be decided, and the names of its
 * two writes, each its button's name and its dialog's title. Amounts are Persian digits, grouped; a
 * return's, an invoice's and a pro-forma's numbers keep Latin digits.
 */

/** «-»: nothing to say, or no document. */
const NONE = '-';

export const RETURN_FLAG_LABELS: Readonly<Record<AppReturnFlag, string>> = {
  'undecided-return': 'مرجوعی تعیین‌تکلیف‌نشده',
  'return-mismatch': 'مغایرت مرجوعی',
  'return-before-start': 'مرجوعی فاکتور پیش از شروع',
};

export const RETURN_STATUS_LABELS: Readonly<Record<AppReturnStatus, string>> = {
  undecided: 'تعیین‌تکلیف‌نشده',
  decided: 'تعیین‌شده',
  'before-start': RETURN_FLAG_LABELS['return-before-start'],
};

/** Shown where «تعیین تکلیف» would be: what comes first. */
export const RETURN_BLOCK_REASONS: Readonly<Record<AppReturnBlock, string>> = {
  'invoice-not-converted': 'ابتدا فاکتور را تبدیل کنید.',
  'invoice-without-terms': 'ابتدا شرایط تسویه فاکتور را ثبت کنید.',
  'bounced-cheque': 'ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.',
  'no-detail-code': 'ابتدا کد تفصیلی مشتری را در نوسا تعریف کنید.',
  'customer-mismatch':
    'این مرجوعی، فاکتور آن یا تسویه‌هایش به حساب مشتری دیگری تعلق دارد؛ ابتدا مغایرت مشتری را برطرف کنید.',
};

/** What names a return: itself, and the invoice returned. */
interface NamedReturn extends AppReturnDocument {
  readonly invoice: AppReturnDocument | null;
}

/** «مرجوعی 7811 فاکتور 10412», each by its reference once Nosa has lost it. */
function returnOfInvoice(salesReturn: NamedReturn | null): string {
  if (salesReturn === null) {
    return 'مرجوعی';
  }
  const { invoice } = salesReturn;
  return `مرجوعی ${invoiceName(salesReturn)} فاکتور ${invoice ? invoiceName(invoice) : NONE}`;
}

export function decideReturnTitle(salesReturn: NamedReturn | null): string {
  return `تعیین تکلیف ${returnOfInvoice(salesReturn)}`;
}

export function undoReturnTitle(salesReturn: NamedReturn | null): string {
  return `برگشت تصمیم ${returnOfInvoice(salesReturn)}`;
}

/** «7811», or «<reference> (در نوسا یافت نشد)»; «-» for none. */
export function returnNumberText(document: AppReturnDocument | null): string {
  return invoiceNumberText(document);
}

/** «مرجوعی: 7811 (۲۰٬۰۰۰٬۰۰۰ ریال)», as the returned invoice's page and its pro-forma's say it. */
export function returnSummaryText(part: Pick<AppReturnPart, 'reference' | 'number' | 'amount'>) {
  const amount = part.amount === null ? '' : ` (${formatPersianNumber(part.amount)} ریال)`;
  return `مرجوعی: ${returnNumberText(part)}${amount}`;
}

/** The flags joined «، »; a decided return Nosa no longer holds says so. */
export function returnFlagsText(part: Pick<AppReturnPart, 'flags' | 'inNosa'>): string {
  const labels = part.flags.map((flag) =>
    flag === 'return-mismatch' && !part.inNosa
      ? `${RETURN_FLAG_LABELS[flag]} — در نوسا یافت نشد`
      : RETURN_FLAG_LABELS[flag],
  );
  return labels.length === 0 ? NONE : labels.join('، ');
}

/** The goods' forecast amount out of range, said by the dialog and for the API's own refusal alike. */
export const RETURN_FORECAST_AMOUNT_RANGE = 'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.';

/** What a return's reductions must come to; `required` is already in Persian digits. */
export function returnReductionTotal(required: string): string {
  return `جمع کسر از تعهدات باید ${required} ریال باشد.`;
}
