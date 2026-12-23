import { describe, expect, it } from 'vitest';

import { AppCheque, AppChequeList } from '../../core/finance/cheques-gateway';
import {
  admitsCheque,
  ChequeFilter,
  chequeAddressOf,
  chequeFilterFrom,
  chequeTotals,
  chequeWarningsText,
} from './cheque-labels';
import { CHEQUES } from './testing/cheques';

const LIST = CHEQUES as AppChequeList;
const [BOUNCED, DUE_TODAY, , AWAITING, SET_ASIDE] = LIST.items;
const TODAY = new Date(2026, 11, 31);

const filter = (changes: Partial<ChequeFilter> = {}): ChequeFilter => ({
  customer: '',
  range: { from: null, to: null },
  state: '',
  ...changes,
});
const admitted = (chosen: ChequeFilter): string[] =>
  LIST.items.filter((cheque) => admitsCheque(chosen, cheque)).map(({ number }) => number);

describe('the cheque list’s filters', () => {
  it('opens on today with no address', () => {
    expect(chequeFilterFrom({}, LIST)).toEqual(filter({ range: { from: TODAY, to: null } }));
  });

  it('reads an empty start as none', () => {
    expect(chequeFilterFrom({ from: '' }, LIST)).toEqual(filter());
  });

  it('reads every filter of the address', () => {
    expect(
      chequeFilterFrom(
        { customer: '02/5/700', from: '2027-01-21', to: '2027-02-19', state: 'passed-on' },
        LIST,
      ),
    ).toEqual({
      customer: '02/5/700',
      range: { from: new Date(2027, 0, 21), to: new Date(2027, 1, 19) },
      state: 'passed-on',
    });
  });

  it('ignores a date, a state and a customer it does not know', () => {
    expect(
      chequeFilterFrom(
        { customer: '02/9/999', from: '2026-13-45', to: 'soon', state: 'lost' },
        LIST,
      ),
    ).toEqual(filter({ range: { from: TODAY, to: null } }));
  });

  it('writes what differs from how the list opens, an open start as empty', () => {
    expect(chequeAddressOf(filter({ range: { from: TODAY, to: null } }), LIST.today)).toEqual({
      customer: null,
      from: null,
      to: null,
      state: null,
    });
    expect(
      chequeAddressOf(
        filter({
          customer: '02/5/700',
          range: { from: null, to: new Date(2027, 1, 19) },
          state: 'bounced',
        }),
        LIST.today,
      ),
    ).toEqual({ customer: '02/5/700', from: '', to: '2027-02-19', state: 'bounced' });
  });

  it('lets a cheque through on both ends of the range, for its customer and state', () => {
    expect(admitted(filter())).toHaveLength(5);
    expect(admitted(filter({ range: { from: TODAY, to: new Date(2027, 0, 22) } }))).toEqual([
      '594400',
      '594227',
    ]);
    expect(admitted(filter({ customer: '02/1/002', state: 'bounced' }))).toEqual([
      '594300',
      '594229',
    ]);
  });
});

describe('the cheque list’s totals', () => {
  it('counts all, then each state present, the set-aside ones only apart', () => {
    expect(chequeTotals(LIST.items)).toEqual([
      '۴ چک، ۲۸٬۰۰۰٬۰۰۰ ریال',
      'نزد صندوق: ۱ چک، ۵٬۰۰۰٬۰۰۰ ریال',
      'واگذارشده: ۱ چک، ۸٬۰۰۰٬۰۰۰ ریال',
      'برگشتی: ۲ چک، ۱۵٬۰۰۰٬۰۰۰ ریال',
      'خارج از فرآیند فروش: ۱ چک، ۷٬۰۰۰٬۰۰۰ ریال',
    ]);
  });

  it('says «—» for an amount of nothing', () => {
    expect(chequeTotals([])).toEqual(['۰ چک، —']);
    expect(chequeTotals([SET_ASIDE])).toEqual([
      '۰ چک، —',
      'خارج از فرآیند فروش: ۱ چک، ۷٬۰۰۰٬۰۰۰ ریال',
    ]);
  });
});

it.each<[AppCheque, string]>([
  [BOUNCED, 'چک برگشتی'],
  [AWAITING, 'چک برگشتی در انتظار وصول'],
  [SET_ASIDE, 'خارج از فرآیند فروش'],
  [DUE_TODAY, '-'],
])('warns of what a cheque needs (%#)', (cheque, text) => {
  expect(chequeWarningsText(cheque)).toBe(text);
});
