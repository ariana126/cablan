import { describe, expect, it } from 'vitest';

import { AppTriageReceipt } from '../../core/finance/receipt-triage-gateway';
import {
  pendingTotalText,
  receiptActionName,
  triageAddressOf,
  triageFilterFrom,
  triageReceiptNames,
} from './receipt-triage-labels';
import { CHEQUE_594227, DEPOSIT_520, DEPOSIT_550 } from './testing/receipt-triage';

const receipt = (row: object) => row as AppTriageReceipt;

describe('the receipts’ names', () => {
  const namesOf = (...rows: object[]) => {
    const receipts = rows.map(receipt);
    const names = triageReceiptNames(receipts);
    return receipts.map((row) => names.get(row));
  };

  it('are a cheque’s number, and the voucher for the rest', () => {
    expect(namesOf(CHEQUE_594227, DEPOSIT_520)).toEqual(['چک 594227', 'دریافت سند 520']);
  });

  it('are the voucher for a cheque line that has no number', () => {
    expect(namesOf({ ...CHEQUE_594227, chequeNumber: null })).toEqual(['دریافت سند 530']);
  });

  it('say whose and how much where two would read alike', () => {
    expect(namesOf(DEPOSIT_520, { ...DEPOSIT_550, voucherNumber: '520' }, CHEQUE_594227)).toEqual([
      'دریافت سند 520 (الکتریک پارس، ۲۰٬۰۰۰٬۰۰۰ ریال)',
      'دریافت سند 520 (پناهنده، ۵٬۰۰۰٬۰۰۰ ریال)',
      'چک 594227',
    ]);
  });

  it('are numbered where even that is the same', () => {
    expect(namesOf(DEPOSIT_520, { ...DEPOSIT_520, receipt: 'rcp-520-2' }, DEPOSIT_550)).toEqual([
      'دریافت سند 520 (الکتریک پارس، ۲۰٬۰۰۰٬۰۰۰ ریال، ردیف 1)',
      'دریافت سند 520 (الکتریک پارس، ۲۰٬۰۰۰٬۰۰۰ ریال، ردیف 2)',
      'دریافت سند 550',
    ]);
  });
});

it('names a row’s button by its own words first', () => {
  expect(receiptActionName('تخصیص به فروش', 'چک 594227')).toBe('تخصیص به فروش: چک 594227');
});

it.each([
  [{ count: 3, amount: 35000000 }, '۳ ردیف، ۳۵٬۰۰۰٬۰۰۰ ریال'],
  [{ count: 0, amount: 0 }, '۰ ردیف، —'],
])('totals the pending ones (%#)', (total, text) => {
  expect(pendingTotalText(total)).toBe(text);
});

describe('the filter in the address', () => {
  it('is the pending ones of any day when the address says nothing', () => {
    expect(triageFilterFrom({})).toEqual({ state: 'pending', date: null });
    expect(triageAddressOf({ state: 'pending', date: null })).toEqual({ state: null, date: null });
  });

  it('comes back as it was written', () => {
    const filter = { state: 'all', date: new Date(2026, 11, 17) } as const;

    expect(triageAddressOf(filter)).toEqual({ state: 'all', date: '2026-12-17' });
    expect(triageFilterFrom({ state: 'all', date: '2026-12-17' })).toEqual(filter);
  });

  it('takes what it can’t read for absent, so that the API is never sent it', () => {
    expect(triageFilterFrom({ state: 'lost', date: '2026-13-40' })).toEqual({
      state: 'pending',
      date: null,
    });
  });
});
