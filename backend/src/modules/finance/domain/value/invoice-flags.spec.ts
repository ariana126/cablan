import { CalendarDate } from './calendar-date.vo';
import { invoiceTermsFlags } from './invoice-flags';
import { InvoiceTerms } from './invoice-terms';
import { Obligation } from './obligation';
import { ActiveSettlement, SettledObligations } from './settled-obligations';
import { UnlinkedInvoice } from './unlinked-invoice';

const NONE = SettledObligations.of([]);

function invoice(overrides: Partial<UnlinkedInvoice> = {}): UnlinkedInvoice {
  return {
    reference: 'inv-10800',
    number: '10800',
    date: CalendarDate.fromString('2026-12-24'),
    customer: { detailCode: '02/5/700', name: 'پناهنده' },
    amount: 50_000_000n,
    totalAmount: 50_000_000n,
    ...overrides,
  };
}

/** 40% on the invoice's day and the remainder 60 days later. */
const TERMS = InvoiceTerms.of([
  {
    amount: { kind: 'percentage', percent: 40 },
    methods: ['cash'],
    due: { basis: 'after-invoice', days: 0 },
  },
  {
    amount: { kind: 'remainder' },
    methods: ['cheque'],
    due: { basis: 'after-invoice', days: 60 },
  },
]);

/** What those terms gave of invoice 10800. */
function derived(): Obligation[] {
  return [
    Obligation.derived({
      termPosition: 0,
      termTitle: 'قسط 1',
      kind: 'firm',
      amount: 20_000_000n,
      dueDate: CalendarDate.fromString('2026-12-24'),
      methods: ['cash'],
    }),
    Obligation.derived({
      termPosition: 1,
      termTitle: 'قسط 2',
      kind: 'firm',
      amount: 30_000_000n,
      dueDate: CalendarDate.fromString('2027-02-22'),
      methods: ['cheque'],
    }),
  ];
}

function paidFrom(accountDetailCode: string): SettledObligations {
  const settlement: ActiveSettlement = {
    id: 'settlement-1',
    kind: 'allocation',
    accountDetailCode,
    source: { document: 'invoice', reference: 'inv-10800' },
    obligationId: 'obligation-1',
    amount: 5_000_000n,
    receiptReference: 'rcp-520-1',
    awaitedBounces: [],
    returnDecisionId: null,
    at: new Date('2026-12-31T06:30:00.000Z'),
  };
  return SettledObligations.of([settlement]);
}

describe('invoiceTermsFlags', () => {
  it('raises none while the terms still give the active obligations', () => {
    expect(
      invoiceTermsFlags(invoice(), TERMS, derived(), NONE, [], []),
    ).toEqual([]);
  });

  it.each<[string, UnlinkedInvoice | null]>([
    ['its amount changed', invoice({ amount: 60_000_000n })],
    [
      'its date changed under a term due after it',
      invoice({ date: CalendarDate.fromString('2026-12-25') }),
    ],
    ['the sales data no longer holds it', null],
    ['it is wholly linked', invoice({ amount: 0n })],
  ])('raises the invoice’s mismatch when %s', (_case, now) => {
    expect(invoiceTermsFlags(now, TERMS, derived(), NONE, [], [])).toEqual([
      'invoice-mismatch',
    ]);
  });

  it('raises the invoice’s mismatch when fixed terms no longer reach its amount', () => {
    const terms = InvoiceTerms.of([
      {
        amount: { kind: 'fixed', rials: 50_000_000n },
        methods: ['cash'],
        due: { basis: 'date', date: CalendarDate.fromString('2026-12-24') },
      },
    ]);
    const obligation = Obligation.derived({
      termPosition: 0,
      termTitle: 'قسط 1',
      kind: 'firm',
      amount: 50_000_000n,
      dueDate: CalendarDate.fromString('2026-12-24'),
      methods: ['cash'],
    });

    expect(
      invoiceTermsFlags(
        invoice({ amount: 60_000_000n }),
        terms,
        [obligation],
        NONE,
        [],
        [],
      ),
    ).toEqual(['invoice-mismatch']);
  });

  it.each<[string, UnlinkedInvoice | null]>([
    ['an unlinked invoice', invoice()],
    ['a wholly linked one', invoice({ amount: 0n })],
    ['one gone', null],
  ])('raises no mismatch without terms: %s', (_case, now) => {
    expect(invoiceTermsFlags(now, null, [], NONE, [], [])).toEqual([]);
  });

  it('raises the customer’s mismatch when another account paid', () => {
    expect(
      invoiceTermsFlags(
        invoice(),
        TERMS,
        derived(),
        paidFrom('02/1/002'),
        [],
        [],
      ),
    ).toEqual(['customer-mismatch']);
  });

  it('raises no customer’s mismatch when its own customer paid', () => {
    expect(
      invoiceTermsFlags(
        invoice(),
        TERMS,
        derived(),
        paidFrom('02/5/700'),
        [],
        [],
      ),
    ).toEqual([]);
  });

  it('says when the customer has no detail code, terms or not', () => {
    const nobodys = invoice({ customer: null });

    expect([
      invoiceTermsFlags(nobodys, TERMS, derived(), NONE, [], []),
      invoiceTermsFlags(nobodys, null, [], NONE, [], []),
    ]).toEqual([['no-detail-code'], ['no-detail-code']]);
  });

  it('lists every flag in the contract’s order', () => {
    expect(
      invoiceTermsFlags(
        invoice({ customer: null, amount: 1n }),
        TERMS,
        derived(),
        paidFrom('02/5/700'),
        ['bounced-cheque-awaiting', 'bounced-cheque'],
        ['return-mismatch', 'undecided-return'],
      ),
    ).toEqual([
      'invoice-mismatch',
      'customer-mismatch',
      'no-detail-code',
      'bounced-cheque',
      'bounced-cheque-awaiting',
      'undecided-return',
      'return-mismatch',
    ]);
  });
});
