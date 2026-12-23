import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { DateRangeFormModel } from '../../core/date/date-range-form';
import { AppCheque, AppChequeList } from '../../core/finance/cheques-gateway';
import { AppChequeState } from '../../core/finance/customer-accounts-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import {
  ACCOUNT_FLAG_LABELS,
  CHEQUE_STATES,
  chequeStateLabel,
  NOTHING,
  SET_ASIDE,
} from './account-labels';
import { rialsOrNone } from './sales-plan-labels';

/**
 * Finance area 8's cheque list: its filters, its totals and its words (design
 * `2026-12-22-finance-follow-up-design.md`; the pinned contract in its plan), the totals and
 * sentences read verbatim by whoever locates them.
 */

/** What the list is narrowed to; `''` is all of them, a bound left open is `null`. */
export interface ChequeFilter {
  readonly customer: string;
  readonly range: DateRangeFormModel;
  readonly state: AppChequeState | '';
}

/** The filter as the page's query parameters. */
export interface ChequeAddress {
  readonly customer?: string;
  /** ISO calendar date; empty for no start, absent for today. */
  readonly from?: string;
  readonly to?: string;
  readonly state?: string;
}

/** The address's filter; what it names that is not here, or is no date, counts as absent. */
export function chequeFilterFrom(address: ChequeAddress, list: AppChequeList): ChequeFilter {
  return {
    customer: list.items.some(({ customer }) => customer.detailCode === address.customer)
      ? (address.customer ?? '')
      : '',
    range: {
      from:
        address.from === ''
          ? null
          : (fromIsoCalendarDate(address.from ?? '') ?? fromIsoCalendarDate(list.today)),
      to: fromIsoCalendarDate(address.to ?? ''),
    },
    state: CHEQUE_STATES.find((state) => state === address.state) ?? '',
  };
}

/** The other way round, `null` for a parameter the address leaves out. */
export function chequeAddressOf(
  { customer, range, state }: ChequeFilter,
  today: string,
): Readonly<Record<keyof ChequeAddress, string | null>> {
  const from = range.from === null ? '' : toIsoCalendarDate(range.from);
  return {
    customer: customer === '' ? null : customer,
    from: from === today ? null : from,
    to: range.to === null ? null : toIsoCalendarDate(range.to),
    state: state === '' ? null : state,
  };
}

/** Both ends of the range included. */
export function admitsCheque(
  { customer, range: { from, to }, state }: ChequeFilter,
  cheque: AppCheque,
): boolean {
  // ISO dates: the later one is the greater text.
  return (
    (customer === '' || cheque.customer.detailCode === customer) &&
    (state === '' || cheque.state === state) &&
    (from === null || cheque.dueDate >= toIsoCalendarDate(from)) &&
    (to === null || cheque.dueDate <= toIsoCalendarDate(to))
  );
}

/**
 * «۲ چک، ۱۵٬۰۰۰٬۰۰۰ ریال» over all of them, then «واگذارشده: …» for each state present. One set
 * aside from the sales process pays nothing here, so it is counted only in its own line, the last.
 */
export function chequeTotals(cheques: readonly AppCheque[]): string[] {
  const counted = cheques.filter(({ setAside }) => !setAside);
  const labelled = [
    ...CHEQUE_STATES.map((state) => ({
      label: chequeStateLabel(state),
      cheques: counted.filter((cheque) => cheque.state === state),
    })),
    { label: SET_ASIDE, cheques: cheques.filter(({ setAside }) => setAside) },
  ].filter((group) => group.cheques.length > 0);
  return [
    totalText(counted),
    ...labelled.map((group) => `${group.label}: ${totalText(group.cheques)}`),
  ];
}

/** «هشدار»: a bounced one that still settles something, one set aside; «-» for neither. */
export function chequeWarningsText({ flag, setAside }: AppCheque): string {
  const warnings = [
    ...(flag === null ? [] : [ACCOUNT_FLAG_LABELS[flag]]),
    ...(setAside ? [SET_ASIDE] : []),
  ];
  return warnings.length === 0 ? NOTHING : warnings.join('، ');
}

function totalText(cheques: readonly AppCheque[]): string {
  const total = cheques.reduce((sum, { amount }) => sum + amount, 0);
  return `${formatPersianNumber(cheques.length)} چک، ${rialsOrNone(total)}`;
}
