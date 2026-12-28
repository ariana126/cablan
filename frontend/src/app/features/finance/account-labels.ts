import {
  AppAccountEntry,
  AppChequeState,
  AppCustomerAccount,
  AppCustomerAccountFlag,
  AppCustomerAccountSummary,
  AppObligationRef,
  AppReceipt,
  AppReceiptCheque,
  AppReceiptFlag,
  AppSettlement,
} from '../../core/finance/customer-accounts-gateway';
import { AppObligationSettlement, AppPaymentMethod } from '../../core/finance/proformas-gateway';
import { AppReceiptRef } from '../../core/finance/receipt-ref';
import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { formatPersianNumber, toLatinDigits } from '../../core/i18n/persian-numerals';
import { invoiceName } from './invoice-labels';
import { proformaName as linkedProformaName } from './link-labels';
import { decideReturnTitle, RETURN_FLAG_LABELS, undoReturnTitle } from './return-labels';
import { methodsText, PREPAYMENT } from './settlement-labels';

/**
 * Finance area 4's words (design `2026-12-21-finance-receipts-credit-design.md` §5.4; the pinned
 * contract's "UI markup contract" in its plan). The acceptance suite reads them verbatim — the
 * account list and page, the buttons, the dialog titles, the amount fields' names and the history —
 * so a change here is a change of that contract. Amounts are Persian digits, grouped; identifiers
 * (voucher, cheque and pro-forma numbers, detail codes) keep Latin digits. Area 5's — a cheque's
 * state, its two flags and its two decisions — are design `2026-12-22-finance-cheques-design.md`'s.
 */

/** What a cell with nothing in it says — the Gherkin's «-». */
export const NOTHING = '-';

/** The account list's search: its field's name, and what it says when nothing matches. */
export const ACCOUNT_SEARCH_LABEL = 'جستجوی نام یا کد تفصیلی';
export const NO_ACCOUNT_MATCHES = 'حسابی با این نام یا کد تفصیلی یافت نشد.';
export const NO_ACCOUNT_MATCHES_HINT =
  'املای نام را بررسی کنید یا بخشی از کد تفصیلی را جستجو کنید.';

const NOT_IN_NOSA = 'در نوسا یافت نشد';

export const ACCOUNT_FLAG_LABELS: Readonly<Record<AppCustomerAccountFlag, string>> = {
  'unallocated-receipt': 'دریافت تخصیص‌نیافته',
  'cheque-mismatch': 'مغایرت چک',
  'receipt-mismatch': 'مغایرت دریافت',
  'customer-mismatch': 'مغایرت مشتری',
  // Finance area 5.
  'bounced-cheque': 'چک برگشتی',
  'bounced-cheque-awaiting': 'چک برگشتی در انتظار وصول',
  // Finance area 7.
  ...RETURN_FLAG_LABELS,
};

/** How each account flag is followed up — on this page, or in Nosa. */
export const ACCOUNT_FLAG_FIXES: Readonly<Record<AppCustomerAccountFlag, string>> = {
  'unallocated-receipt': 'دریافت را در بخش «دریافت‌ها» تخصیص دهید یا به اعتبار منتقل کنید.',
  'cheque-mismatch':
    'سطرهای چک یک سند و چک‌های مشتری در آن در نوسا با هم نمی‌خوانند؛ سند را در نوسا اصلاح کنید.',
  'receipt-mismatch':
    'دریافتی که از آن تسویه شده در نوسا تغییر کرده است؛ تسویه‌های آن را بررسی کنید و در صورت نیاز برگردانید.',
  'customer-mismatch':
    'پیش‌فاکتور یا فاکتوری که از این حساب تسویه شده اکنون در نوسا به مشتری دیگری تعلق دارد؛ تسویه‌های آن را برگردانید.',
  'bounced-cheque':
    'چکی که از آن تسویه شده برگشت خورده است؛ در بخش «دریافت‌ها» آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.',
  'bounced-cheque-awaiting':
    'چک برگشتی در انتظار وصول است؛ اگر وصول نمی‌شود آن را به پرداخت‌نشده برگردانید.',
  'undecided-return':
    'در بخش «مرجوعی‌ها» تعیین کنید چه مقدار از مرجوعی از تعهدات فاکتور کم شود و چه مقدار به اعتبار برود.',
  'return-mismatch':
    'مرجوعی تعیین‌شده در نوسا تغییر کرده یا فاکتور آن دوباره بدهکار شده است؛ تصمیم آن را در بخش «مرجوعی‌ها» برگردانید و در صورت نیاز دوباره تعیین تکلیف کنید.',
  'return-before-start':
    'فاکتور این مرجوعی پیش از تاریخ شروع است یا در نوسا یافت نشد؛ هنوز قابل تعیین تکلیف نیست.',
};

const RECEIPT_FLAG_LABELS: Readonly<Record<AppReceiptFlag, string>> = {
  'cheque-mismatch': ACCOUNT_FLAG_LABELS['cheque-mismatch'],
  'receipt-mismatch': ACCOUNT_FLAG_LABELS['receipt-mismatch'],
  'bounced-cheque': ACCOUNT_FLAG_LABELS['bounced-cheque'],
  'bounced-cheque-awaiting': ACCOUNT_FLAG_LABELS['bounced-cheque-awaiting'],
};

const CHEQUE_STATE_LABELS: Readonly<Record<AppChequeState, string>> = {
  'in-hand': 'نزد صندوق',
  'passed-on': 'واگذارشده',
  'in-collection': 'در جریان وصول',
  cashed: 'وصول‌شده',
  bounced: 'برگشتی',
  'handed-back': 'عودت به مشتری',
};

const RECEIPT_KIND_LABELS: Readonly<Record<NonNullable<AppReceipt['kind']>, string>> = {
  cheque: 'چک',
  cash: 'نقد/واریز',
};

/** The page's two account-wide actions: their buttons and their dialogs' titles. */
export const SPEND_CREDIT = 'تسویه از اعتبار';
export const SET_OPENING_CREDIT = 'ثبت اعتبار اولیه';
/** A debt from before finance's start date: its recording and its undo, each button and dialog. */
export const RECORD_OPENING_OBLIGATION = 'ثبت تعهد اولیه';
export const UNDO_OPENING_OBLIGATION = 'برگشت تعهد اولیه';
/** Where an opening obligation's pro-forma number would show. */
const PREVIOUS_ACCOUNT = 'حساب قبلی';

/** Where a pro-forma's settlement came from when it is the customer's credit. */
export const FROM_CREDIT = 'اعتبار حساب مشتری';

/** «حساب مشتری الکتریک پارس (02/1/002)» — the code stands in for a name Nosa lacks. */
export function accountHeading(
  account: Pick<AppCustomerAccountSummary, 'name' | 'detailCode'>,
): string {
  return `حساب مشتری ${account.name ?? account.detailCode} (${account.detailCode})`;
}

/** The labels joined «، », «-» for none. */
export function accountFlagsText(flags: readonly AppCustomerAccountFlag[]): string {
  return joined(flags.map((flag) => ACCOUNT_FLAG_LABELS[flag]));
}

/** A receipt's flags; a mismatch on one Nosa no longer holds says so. */
export function receiptFlagsText(receipt: Pick<AppReceipt, 'flags' | 'inNosa'>): string {
  return joined(
    receipt.flags.map((flag) =>
      flag === 'receipt-mismatch' && !receipt.inNosa
        ? `${RECEIPT_FLAG_LABELS[flag]} — ${NOT_IN_NOSA}`
        : RECEIPT_FLAG_LABELS[flag],
    ),
  );
}

export function receiptKindText(receipt: Pick<AppReceipt, 'kind'>): string {
  return receipt.kind === null ? NOTHING : RECEIPT_KIND_LABELS[receipt.kind];
}

/** In the order the cheque list offers and totals them. */
export const CHEQUE_STATES = Object.keys(CHEQUE_STATE_LABELS) as readonly AppChequeState[];

/** What became of a cheque, in a word or two — the sales cash plan's «وضعیت چک». */
export function chequeStateLabel(state: AppChequeState): string {
  return CHEQUE_STATE_LABELS[state];
}

/**
 * «وضعیت چک»: what became of a split cheque, followed by the day it bounced while it is bounced or
 * handed back — «برگشتی ۱۴۰۵/۱۰/۰۲»; «-» for anything else a receipt can be.
 */
export function chequeStateText({
  cheque,
}: {
  readonly cheque: Pick<AppReceiptCheque, 'state' | 'bouncedOn'> | null;
}): string {
  if (cheque === null) {
    return NOTHING;
  }
  const label = chequeStateLabel(cheque.state);
  const dated = cheque.state === 'bounced' || cheque.state === 'handed-back';
  return dated && cheque.bouncedOn !== null
    ? `${label} ${formatJalaliCalendarDate(cheque.bouncedOn)}`
    : label;
}

/** Nosa's description; a receipt Nosa no longer holds by its reference. */
export function receiptDescriptionText(
  receipt: Pick<AppReceipt, 'description' | 'inNosa' | 'reference'>,
): string {
  if (!receipt.inNosa) {
    return `${receipt.reference} (${NOT_IN_NOSA})`;
  }
  return receipt.description ?? NOTHING;
}

/**
 * Every receipt's label (the contract's "Receipt label"): the server's own wherever a settlement or
 * a history entry names the receipt, else built by the same rule — «چک <number>» for a split cheque,
 * «دریافت سند <voucher>» for a line (« (<k>)» when the customer has several lines in that voucher, in
 * the order the page lists them), «دریافت <reference>» for one Nosa no longer holds.
 */
export function receiptLabels(
  account: Pick<AppCustomerAccount, 'receipts' | 'settlements'> &
    Partial<Pick<AppCustomerAccount, 'history'>>,
): ReadonlyMap<string, string> {
  const linesPerVoucher = new Map<string, string[]>();
  for (const receipt of account.receipts) {
    if (receipt.inNosa && receipt.cheque === null && receipt.voucherNumber !== null) {
      const lines = linesPerVoucher.get(receipt.voucherNumber) ?? [];
      lines.push(receipt.reference);
      linesPerVoucher.set(receipt.voucherNumber, lines);
    }
  }
  const labels = new Map<string, string>();
  for (const receipt of account.receipts) {
    labels.set(receipt.reference, builtLabel(receipt, linesPerVoucher));
  }
  const named = [...account.settlements, ...(account.history ?? [])]
    .map((row) => row.receipt)
    .filter((ref): ref is AppReceiptRef => ref !== null);
  for (const ref of named) {
    if (ref.label !== '') {
      labels.set(ref.reference, ref.label);
    }
  }
  return labels;
}

function builtLabel(receipt: AppReceipt, linesPerVoucher: ReadonlyMap<string, string[]>): string {
  if (!receipt.inNosa || receipt.voucherNumber === null) {
    return `دریافت ${receipt.reference}`;
  }
  if (receipt.cheque !== null) {
    return `چک ${receipt.cheque.number}`;
  }
  const lines = linesPerVoucher.get(receipt.voucherNumber) ?? [];
  const place = lines.length > 1 ? ` (${lines.indexOf(receipt.reference) + 1})` : '';
  return `دریافت سند ${receipt.voucherNumber}${place}`;
}

/** «تخصیص <label>» — the allocate dialog's title and its row button's name. */
export function allocateTitle(label: string): string {
  return `تخصیص ${label}`;
}

export function moveToCreditTitle(label: string): string {
  return `انتقال ${label} به اعتبار`;
}

/** The two decisions on a bounced cheque (area 5): each its button's name and its dialog's title. */
export function returnToUnpaidTitle(label: string): string {
  return `برگشت ${label} به پرداخت‌نشده`;
}

export function awaitCollectionTitle(label: string): string {
  return `در انتظار وصول ${label}`;
}

/** A pro-forma inside a sentence or a name: its number, else (Nosa lost it) its reference. */
function proformaName(obligation: AppObligationRef): string {
  return obligation.proformaNumber ?? obligation.proformaReference ?? NOTHING;
}

/**
 * A table's «پیش‌فاکتور» cell: the number, or «<reference> (در نوسا یافت نشد)»; «-» for an invoice's
 * own obligation (area 3b); «حساب قبلی» for an opening one.
 */
export function proformaNumberText(obligation: AppObligationRef): string {
  if (obligation.opening) {
    return PREVIOUS_ACCOUNT;
  }
  if (obligation.proformaReference === null) {
    return NOTHING;
  }
  return obligation.proformaNumber ?? `${obligation.proformaReference} (${NOT_IN_NOSA})`;
}

/** A table's «روش پرداخت» cell: an opening obligation was agreed with none. */
export function obligationMethodsText(methods: readonly AppPaymentMethod[]): string {
  return methodsText(methods) || '—';
}

function openingDue(obligation: AppObligationRef | null): string {
  const day = obligation?.openingDueDate ?? null;
  return `سررسید ${day === null ? NOTHING : formatJalaliCalendarDate(day)}`;
}

/**
 * «پیش‌پرداخت پیش‌فاکتور 1405090801»; an invoice's title already names it: «قسط 1 فاکتور 10800»; an
 * opening one, which all share a title: «تعهد اولیه حساب قبلی سررسید ۱۴۰۵/۱۰/۱۵».
 */
export function obligationName(obligation: AppObligationRef | null): string {
  if (obligation === null) {
    return '';
  }
  if (obligation.opening) {
    return `${obligation.title} ${PREVIOUS_ACCOUNT} ${openingDue(obligation)}`;
  }
  return obligation.proformaReference === null
    ? obligation.title
    : `${obligation.title} پیش‌فاکتور ${proformaName(obligation)}`;
}

function receiptName(receipt: AppReceiptRef | null): string {
  return receipt?.label ?? '';
}

/** «مبلغ <title> پیش‌فاکتور <n>» — an allocatable row's amount field. */
export function amountFieldLabel(obligation: AppObligationRef): string {
  return `مبلغ ${obligationName(obligation)}`;
}

/**
 * «تخصیص <receipt> به <title> پیش‌فاکتور <n>», «انتقال <receipt> به اعتبار», «خرج اعتبار برای …»; a
 * return's (area 7) «کسر مرجوعی <n> از <title> …» and «اعتبار مرجوعی <n>»; a close's (area 7b)
 * «آزادسازی <title> پیش‌فاکتور <n>».
 */
export function settlementText(
  settlement: Pick<AppSettlement, 'kind' | 'receipt' | 'obligation' | 'salesReturn'>,
): string {
  switch (settlement.kind) {
    case 'allocation':
      return `تخصیص ${receiptName(settlement.receipt)} به ${obligationName(settlement.obligation)}`;
    case 'credit-move':
      return `انتقال ${receiptName(settlement.receipt)} به اعتبار`;
    case 'credit-spend':
      return `خرج اعتبار برای ${obligationName(settlement.obligation)}`;
    case 'return':
      return `کسر ${returnName(settlement)} از ${obligationName(settlement.obligation)}`;
    case 'return-credit':
      return `اعتبار ${returnName(settlement)}`;
    case 'release':
      return `آزادسازی ${obligationName(settlement.obligation)}`;
  }
}

function returnName({ salesReturn }: Pick<AppSettlement, 'salesReturn'>): string {
  return salesReturn === null ? 'مرجوعی' : `مرجوعی ${invoiceName(salesReturn)}`;
}

/** «برگشت <settlement>» — the undo button's name and its dialog's title. */
export function undoSettlementTitle(
  settlement: Pick<AppSettlement, 'kind' | 'receipt' | 'obligation' | 'salesReturn'>,
): string {
  return `برگشت ${settlementText(settlement)}`;
}

/** One history entry's «تغییر», the amount grouped after a colon; a return's entry names it alone. */
export function historyEntryText(entry: AppAccountEntry): string {
  const amount = entry.amount === null ? '' : `: ${formatPersianNumber(entry.amount)}`;
  const receipt = receiptName(entry.receipt);
  const obligation = obligationName(entry.obligation);
  switch (entry.action) {
    case 'allocate':
      return `تخصیص ${receipt} به ${obligation}${amount}`;
    case 'undo-allocation':
      return `برگشت تخصیص ${receipt} به ${obligation}${amount}`;
    case 'move-to-credit':
      return `انتقال ${receipt} به اعتبار${amount}`;
    case 'undo-credit-move':
      return `برگشت انتقال ${receipt} به اعتبار${amount}`;
    case 'spend-credit':
      return `خرج اعتبار برای ${obligation}${amount}`;
    case 'undo-credit-spend':
      return `برگشت خرج اعتبار برای ${obligation}${amount}`;
    case 'set-opening-credit':
      return `${SET_OPENING_CREDIT}${amount}`;
    case 'record-opening-obligation':
      return `${RECORD_OPENING_OBLIGATION} ${openingDue(entry.obligation)}${amount}`;
    case 'undo-opening-obligation':
      return `${UNDO_OPENING_OBLIGATION} ${openingDue(entry.obligation)}${amount}`;
    case 'return-cheque':
      return `برگشت چک به پرداخت‌نشده: ${receipt}`;
    case 'await-cheque':
      return `در انتظار وصول: ${receipt}`;
    case 'decide-return':
      return decideReturnTitle(entry.salesReturn);
    case 'undo-return':
      return undoReturnTitle(entry.salesReturn);
    // An ending's first entry has no obligation, its amount what went to credit in all; each other
    // names the prepayment something was released of.
    case 'free-proforma':
      return `آزادسازی ${entry.obligation?.title ?? 'دریافتی‌های'} پیش‌فاکتور ${endedProforma(entry)}${amount}`;
    case 'undo-release':
      return `برگشت آزادسازی ${entry.obligation?.title ?? PREPAYMENT} پیش‌فاکتور ${endedProforma(entry)}${amount}`;
  }
}

function endedProforma({ proforma }: AppAccountEntry): string {
  return proforma === null ? NOTHING : linkedProformaName(proforma);
}

/**
 * The pro-forma page's «از»: «<receipt label> (<description>)», the label alone, the credit, or
 * (area 7) «مرجوعی <n>».
 */
export function obligationSourceText(settlement: AppObligationSettlement): string {
  if (settlement.kind === 'return') {
    return `مرجوعی ${settlement.returnNumber ?? `(${NOT_IN_NOSA})`}`;
  }
  if (settlement.kind === 'credit-spend' || settlement.receipt === null) {
    return FROM_CREDIT;
  }
  const { label, description } = settlement.receipt;
  return description ? `${label} (${description})` : label;
}

/**
 * A Rial amount as typed: Persian, Arabic-Indic or Latin digits, grouped with «,» or «٬» or spaces.
 * `null` for nothing typed, `NaN` for anything but a whole number ≥ 0.
 */
export function parseRialAmount(text: string): number | null {
  const plain = toLatinDigits(text).replace(/[,٬\s]/g, '');
  if (plain === '') {
    return null;
  }
  return /^\d+$/.test(plain) ? Number(plain) : NaN;
}

function joined(labels: readonly string[]): string {
  return labels.length === 0 ? NOTHING : labels.join('، ');
}

export const AMOUNT_REQUIRED = 'مبلغ را وارد کنید.';
const AMOUNT_NOT_WHOLE = 'مبلغ را با رقم و بدون اعشار بنویسید.';
const AMOUNT_NOT_POSITIVE = 'مبلغ باید بیشتر از صفر باشد.';

/**
 * What is wrong with a Rial amount as typed, `undefined` when nothing is: blank (unless `optional`),
 * not a whole number, or zero where it must be above it.
 */
export function rialAmountError(
  text: string,
  { allowZero = false, optional = false }: { allowZero?: boolean; optional?: boolean } = {},
): string | undefined {
  const amount = parseRialAmount(text);
  if (amount === null) {
    return optional ? undefined : AMOUNT_REQUIRED;
  }
  if (Number.isNaN(amount)) {
    return AMOUNT_NOT_WHOLE;
  }
  return amount === 0 && !allowZero ? AMOUNT_NOT_POSITIVE : undefined;
}
