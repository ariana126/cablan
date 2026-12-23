import { CalendarDate } from './calendar-date.vo';
import { FinanceStartDate } from './finance-start-date.vo';
import { ReturnDecisionView } from './return-decision';
import { documentReturnFlags, returnPartFlags } from './return-flags';
import { ReturnPart } from './return-part';

const START = FinanceStartDate.fromString('2026-10-01');
const CODE = '02/5/647';

function part(overrides: Partial<ReturnPart> = {}): ReturnPart {
  return {
    reference: 'ret-7811-10412-0',
    number: '7811',
    date: CalendarDate.fromString('2027-01-10'),
    customer: { detailCode: CODE, name: 'حاج اصغر' },
    invoice: invoiceDated('2026-12-29'),
    proforma: null,
    amount: 20_000_000n,
    ...overrides,
  };
}

function invoiceDated(date: string): ReturnPart['invoice'] {
  return {
    reference: 'inv-10412',
    number: '10412',
    date: CalendarDate.fromString(date),
  };
}

function decision(credit: bigint): ReturnDecisionView {
  return {
    id: 'decision-1',
    detailCode: CODE,
    partReference: 'ret-7811-10412-0',
    invoiceReference: 'inv-10412',
    proformaReference: null,
    amount: 20_000_000n,
    reduction: 20_000_000n - credit,
    credit,
    forecast: null,
    by: { userId: 'user-8', name: 'کریمی' },
    at: new Date('2027-01-11T06:30:00.000Z'),
    version: 1,
    undo: null,
    inForce: true,
  };
}

const WITH_CREDIT = decision(6_000_000n);
const ALL_REDUCTION = decision(0n);

describe('returnPartFlags', () => {
  it.each([
    ['no decision', part(), null, 0n, ['undecided-return']],
    ['a decision that still fits', part(), WITH_CREDIT, 0n, []],
    [
      'another amount in the sales data',
      part({ amount: 19_999_999n }),
      WITH_CREDIT,
      0n,
      ['return-mismatch'],
    ],
    [
      'another customer in the sales data',
      part({ customer: { detailCode: '02/1/001', name: 'آرین سیم' } }),
      WITH_CREDIT,
      0n,
      ['return-mismatch'],
    ],
    [
      'no customer in the sales data any more',
      part({ customer: null }),
      WITH_CREDIT,
      0n,
      ['return-mismatch'],
    ],
    [
      'a part gone from the sales data',
      null,
      ALL_REDUCTION,
      0n,
      ['return-mismatch'],
    ],
    [
      'a part re-dated before the start',
      part({ date: CalendarDate.fromString('2026-09-30') }),
      ALL_REDUCTION,
      0n,
      ['return-mismatch'],
    ],
    [
      'credit given and the invoice owing again',
      part(),
      WITH_CREDIT,
      1n,
      ['return-mismatch'],
    ],
    ['no credit given and the invoice owing', part(), ALL_REDUCTION, 1n, []],
    [
      'an invoice one day before the start',
      part({ invoice: invoiceDated('2026-09-30') }),
      null,
      0n,
      ['return-before-start'],
    ],
    [
      'an invoice dated the start',
      part({ invoice: invoiceDated('2026-10-01') }),
      null,
      0n,
      ['undecided-return'],
    ],
    ['no invoice', part({ invoice: null }), null, 0n, ['return-before-start']],
    ['neither a part nor a decision', null, null, 0n, []],
  ] as const)('with %s', (_case, held, decided, owes, flags) => {
    expect(returnPartFlags(held, decided, START, owes)).toEqual(flags);
  });
});

describe('documentReturnFlags', () => {
  it('keeps each once, in order, without what only the customer’s account shows', () => {
    expect(
      documentReturnFlags([
        'return-before-start',
        'return-mismatch',
        'undecided-return',
        'return-mismatch',
      ]),
    ).toEqual(['undecided-return', 'return-mismatch']);
  });

  it('is empty for a document whose returns raise none', () => {
    expect(documentReturnFlags(['return-before-start'])).toEqual([]);
  });
});
