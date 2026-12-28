import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import {
  AppReceiptState,
  AppReceiptTriage,
  AppReceiptTriageFilter,
  AppTriageDecision,
  AppTriageReceipt,
} from '../../core/finance/receipt-triage-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { rialsOrNone } from './sales-plan-labels';

/**
 * The words of «دریافت پرداخت» (design `2026-12-28-finance-receipt-triage-design.md`), read verbatim
 * by whoever locates them. «تخصیص» alone already means allocating an amount to an obligation, so the
 * treasurer's act is always «تخصیص به فروش».
 */
export const TRIAGE_STATE_LABELS: Readonly<Record<AppReceiptState, string>> = {
  pending: 'منتظر تصمیم',
  'to-sales': 'تخصیص‌یافته به فروش',
  'set-aside': 'کنارگذاشته',
};

/** A decision: its button, and its entry in the history. */
export const TRIAGE_DECISION_LABELS: Readonly<Record<AppTriageDecision['kind'], string>> = {
  'to-sales': 'تخصیص به فروش',
  'set-aside': 'کنار گذاشتن',
};

export const TRIAGE_HISTORY = 'سابقه';

/** The state filter's options, the first being where the page opens. */
export const TRIAGE_STATE_OPTIONS: readonly {
  readonly value: AppReceiptTriageFilter['state'];
  readonly label: string;
}[] = [
  { value: 'pending', label: TRIAGE_STATE_LABELS.pending },
  { value: 'to-sales', label: TRIAGE_STATE_LABELS['to-sales'] },
  { value: 'set-aside', label: TRIAGE_STATE_LABELS['set-aside'] },
  { value: 'all', label: 'همه' },
];

/**
 * What each receipt's buttons and dialogs call it: «چک <number>», or «دریافت سند <voucher>». Where two
 * on the list would read alike, whose it is and how much follows, and only where that is the same too,
 * its place among them. Not a place in the voucher, as on the customer's account: a filter hides rows,
 * so counting them here would number them otherwise.
 */
export function triageReceiptNames(
  receipts: readonly AppTriageReceipt[],
): ReadonlyMap<AppTriageReceipt, string> {
  const short = receipts.map(shortName);
  const full = receipts.map(
    ({ customerName, amount }, index) => `${short[index]} (${customerName}، ${rialsOrNone(amount)}`,
  );
  const timesShort = countOf(short);
  const timesFull = countOf(full);
  const places = new Map<string, number>();
  return new Map(
    receipts.map((receipt, index) => {
      if (timesShort.get(short[index]) === 1) {
        return [receipt, short[index]];
      }
      if (timesFull.get(full[index]) === 1) {
        return [receipt, `${full[index]})`];
      }
      const place = (places.get(full[index]) ?? 0) + 1;
      places.set(full[index], place);
      return [receipt, `${full[index]}، ردیف ${place})`];
    }),
  );
}

function countOf(names: readonly string[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const name of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

function shortName({ chequeNumber, voucherNumber }: AppTriageReceipt): string {
  return chequeNumber === null ? `دریافت سند ${voucherNumber}` : `چک ${chequeNumber}`;
}

/** A row button's accessible name: the word it shows, then its receipt. */
export function receiptActionName(action: string, receiptName: string): string {
  return `${action}: ${receiptName}`;
}

/** «۳ ردیف، ۳۵٬۰۰۰٬۰۰۰ ریال». */
export function pendingTotalText({ count, amount }: AppReceiptTriage['pendingTotal']): string {
  return `${formatPersianNumber(count)} ردیف، ${rialsOrNone(amount)}`;
}

/** What the page is narrowed to; a `null` date is any day. */
export interface TriageFilter {
  readonly state: AppReceiptTriageFilter['state'];
  readonly date: Date | null;
}

/** The filter as the page's query parameters. */
export interface TriageAddress {
  readonly state?: string;
  /** ISO calendar date. */
  readonly date?: string;
}

/** The address's filter; an unknown state or what is no date counts as absent. */
export function triageFilterFrom({ state, date }: TriageAddress): TriageFilter {
  return {
    state: TRIAGE_STATE_OPTIONS.find(({ value }) => value === state)?.value ?? 'pending',
    date: fromIsoCalendarDate(date ?? ''),
  };
}

/** The other way round, `null` for a parameter the address leaves out. */
export function triageAddressOf({
  state,
  date,
}: TriageFilter): Readonly<Record<keyof TriageAddress, string | null>> {
  return {
    state: state === 'pending' ? null : state,
    date: date === null ? null : toIsoCalendarDate(date),
  };
}
