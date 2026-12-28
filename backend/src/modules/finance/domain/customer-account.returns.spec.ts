import {
  AccountWriteContext,
  CustomerAccount,
} from './customer-account.aggregate';
import { ReturnDecided } from './events/return-decided.event';
import { ReturnDecisionUndone } from './events/return-decision-undone.event';
import { CreditAlreadySpent } from './exceptions/credit-already-spent.exception';
import { CustomerAccountChanged } from './exceptions/customer-account-changed.exception';
import { InvoiceObligationNotFound } from './exceptions/invoice-obligation-not-found.exception';
import { InvoiceSettledFromAnotherAccount } from './exceptions/invoice-settled-from-another-account.exception';
import { ObligationAmountExceeded } from './exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFound } from './exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from './exceptions/obligation-of-another-customer.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { ReturnAlreadyDecided } from './exceptions/return-already-decided.exception';
import { ReturnAmountChanged } from './exceptions/return-amount-changed.exception';
import { ReturnBeforeStart } from './exceptions/return-before-start.exception';
import { ReturnChequeUndecided } from './exceptions/return-cheque-undecided.exception';
import { ReturnDecisionNotFound } from './exceptions/return-decision-not-found.exception';
import { ReturnForecastAmountInvalid } from './exceptions/return-forecast-amount-invalid.exception';
import { ReturnForecastBeforeReturn } from './exceptions/return-forecast-before-return.exception';
import { ReturnInvoiceNotConverted } from './exceptions/return-invoice-not-converted.exception';
import { ReturnInvoiceWithoutTerms } from './exceptions/return-invoice-without-terms.exception';
import { ReturnNotFound } from './exceptions/return-not-found.exception';
import { ReturnReductionMismatch } from './exceptions/return-reduction-mismatch.exception';
import { ReturnedForecastConverted } from './exceptions/returned-forecast-converted.exception';
import { SettlementAlreadyUndone } from './exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from './exceptions/settlement-amount-zero.exception';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { SettledObligationRef, stillOwed } from './value/account-amounts';
import { UNDOABLE_SETTLEMENT_KINDS } from './value/account-settlement';
import { CalendarDate } from './value/calendar-date.vo';
import { FinanceStartDate } from './value/finance-start-date.vo';
import { Receipt } from './value/receipt';
import {
  ReturnDecisionFacts,
  ReturnDecisionRequest,
  ReturnDecisionUndoFacts,
  ReturnDocument,
} from './value/return-decision';
import { returnPartFlags } from './value/return-flags';
import { ReturnPart } from './value/return-part';
import {
  ActiveSettlement,
  SettledObligations,
} from './value/settled-obligations';

// Design §5.3's example: invoice 10412 of 20,000,000, converted on pro-forma
// 1405090801 with a share of 6,000,000 and two firm instalments of 7,000,000.
const CODE = '02/5/647';
const START = FinanceStartDate.fromString('2026-10-01');
const NOW = new Date('2027-01-11T06:30:00.000Z');
const LATER = new Date('2027-01-12T06:30:00.000Z');
const PROFORMA = { document: 'proforma', reference: 'pf-1' } as const;
const INVOICE = { document: 'invoice', reference: 'inv-10412' } as const;

function context(at = NOW): AccountWriteContext {
  return { by: { userId: 'user-8', name: 'کریمی' }, at, customerName: 'اصغر' };
}

function part(overrides: Partial<ReturnPart> = {}): ReturnPart {
  return {
    reference: 'ret-7811',
    number: '7811',
    date: CalendarDate.fromString('2027-01-10'),
    customer: { detailCode: CODE, name: 'اصغر' },
    invoice: {
      reference: 'inv-10412',
      number: '10412',
      date: CalendarDate.fromString('2026-12-29'),
    },
    proforma: { reference: 'pf-1', number: '1405090801' },
    amount: 20_000_000n,
    ...overrides,
  };
}

const SECOND = part({
  reference: 'ret-7812',
  number: '7812',
  amount: 10_000_000n,
});
const UNLINKED = part({ proforma: null });

/** The settlements every account holds, read under the lock: `account`'s own, then `others`. */
function settledBy(
  account: CustomerAccount,
  others: readonly ActiveSettlement[] = [],
): SettledObligations {
  return SettledObligations.underLock([
    ...account.activeSettlements().flatMap((settlement) =>
      settlement.obligation === null
        ? []
        : [
            {
              id: settlement.id,
              kind: settlement.kind as ActiveSettlement['kind'],
              accountDetailCode: account.detailCode(),
              source: settlement.obligation.source,
              obligationId: settlement.obligation.obligationId,
              amount: settlement.amount,
              receiptReference: settlement.receiptReference,
              awaitedBounces: [],
              returnDecisionId: null,
              at: settlement.at,
            },
          ],
    ),
    ...others,
  ]);
}

function document(
  account: CustomerAccount,
  overrides: Partial<ReturnDocument> = {},
): ReturnDocument {
  return {
    source: PROFORMA,
    documentNumber: '1405090801',
    customerDetailCode: CODE,
    obligations: [
      { obligationId: 'ob-1', title: 'قسط 1 فاکتور 10412', amount: 7_000_000n },
      { obligationId: 'ob-2', title: 'قسط 2 فاکتور 10412', amount: 7_000_000n },
    ],
    settled: settledBy(account),
    bounceOf: () => null,
    ...overrides,
  };
}

function facts(
  account: CustomerAccount,
  overrides: Partial<ReturnDecisionFacts> = {},
): ReturnDecisionFacts {
  return {
    part: part(),
    start: START,
    document: document(account),
    proforma: { approved: true, version: 4 },
    ...overrides,
  };
}

const BOTH = [
  { obligationId: 'ob-1', amount: 7_000_000n },
  { obligationId: 'ob-2', amount: 7_000_000n },
];
const FORECAST = {
  amount: 20_000_000n,
  date: CalendarDate.fromString('2027-03-01'),
  expectedProformaVersion: 4,
};

function request(
  overrides: Partial<ReturnDecisionRequest> = {},
): ReturnDecisionRequest {
  return {
    partReference: 'ret-7811',
    expectedAmount: 20_000_000n,
    rows: BOTH,
    forecast: null,
    ...overrides,
  };
}

function undoFacts(
  overrides: Partial<ReturnDecisionUndoFacts> = {},
): ReturnDecisionUndoFacts {
  return {
    part: part(),
    proforma: null,
    forecastConverted: false,
    ...overrides,
  };
}

/** Return 7811 decided as proposed (version 1): 14,000,000 reduction, 6,000,000 credit. */
function decided(overrides: Partial<ReturnDecisionRequest> = {}) {
  const account = CustomerAccount.opened(CODE);
  const decision = account.decideReturn(
    0,
    request(overrides),
    facts(account),
    context(),
  );
  account.releaseEvents();
  return { account, decision };
}

function settledOn(account: CustomerAccount, obligationId: string): bigint {
  return account.settledOn({ source: PROFORMA, obligationId });
}

function cash(amount: bigint): Receipt {
  return {
    reference: 'rcp-520-1',
    kind: 'cash',
    customer: { detailCode: CODE, name: 'اصغر' },
    date: CalendarDate.fromString('2026-12-30'),
    voucherNumber: '520',
    lineInVoucher: null,
    description: null,
    cheque: null,
    amount,
    chequeMismatch: false,
  };
}

/** Pays `amount` of an instalment, from the receipt or the customer's credit. */
function pay(
  account: CustomerAccount,
  from: 'receipt' | 'credit',
  obligationId: string,
  amount: bigint,
): SettledObligationRef {
  const rows = [
    {
      target: {
        found: 'obligation' as const,
        obligation: {
          source: PROFORMA,
          documentNumber: '1405090801',
          obligationId,
          title: 'قسط',
          kind: 'firm' as const,
          active: true,
          amount: 7_000_000n,
          customerDetailCode: CODE,
          settled: settledBy(account),
        },
      },
      amount,
    },
  ];
  if (from === 'credit') {
    account.spendCredit(account.version(), rows, context());
  } else {
    if (account.receiptStateOf('rcp-520-1') !== 'to-sales') {
      account.allocateToSales(
        account.version(),
        'rcp-520-1',
        cash(30_000_000n),
        null,
        context(),
      );
    }
    account.allocate(
      account.version(),
      'rcp-520-1',
      cash(30_000_000n),
      rows,
      context(),
    );
  }
  return { source: PROFORMA, obligationId };
}

function state(account: CustomerAccount) {
  return {
    version: account.version(),
    settlements: account.settlements(),
    decisions: account.returnDecisions(),
    entries: account.entries(),
    credit: account.creditBalance(),
  };
}

describe('deciding a sales return', () => {
  it('settles each picked obligation and credits the rest, as one write', () => {
    const { account: sut, decision } = decided();

    expect(sut.version()).toBe(1);
    expect(
      sut
        .activeSettlements()
        .map((each) => [
          each.kind,
          each.obligation?.obligationId ?? null,
          each.receiptReference,
          each.amount,
          each.returnDecisionId,
          each.version,
        ]),
    ).toEqual([
      ['return', 'ob-1', null, 7_000_000n, decision.id, 1],
      ['return', 'ob-2', null, 7_000_000n, decision.id, 1],
      ['return-credit', null, null, 6_000_000n, decision.id, 1],
    ]);
    expect(settledOn(sut, 'ob-1')).toBe(7_000_000n);
    expect(settledOn(sut, 'ob-2')).toBe(7_000_000n);
    expect(sut.creditBalance()).toBe(6_000_000n);
  });

  it('keeps the decision with what it applied, and gives it back', () => {
    const { account: sut, decision } = decided({ forecast: FORECAST });

    expect(sut.returnDecisions()).toEqual([decision]);
    expect(decision).toEqual({
      id: expect.any(String) as string,
      detailCode: CODE,
      partReference: 'ret-7811',
      invoiceReference: 'inv-10412',
      proformaReference: 'pf-1',
      amount: 20_000_000n,
      reduction: 14_000_000n,
      credit: 6_000_000n,
      forecast: {
        amount: 20_000_000n,
        date: CalendarDate.fromString('2027-03-01'),
      },
      by: { userId: 'user-8', name: 'کریمی' },
      at: NOW,
      version: 1,
      undo: null,
      inForce: true,
    });
  });

  it('writes one history entry naming the decision', () => {
    const { account: sut, decision } = decided();

    expect(sut.entries()).toEqual([
      {
        action: 'decide-return',
        by: { userId: 'user-8', name: 'کریمی' },
        at: NOW,
        version: 1,
        reason: null,
        amount: 20_000_000n,
        receiptReference: null,
        obligation: null,
        settlementId: null,
        returnDecisionId: decision.id,
      },
    ]);
  });

  it('records one event with the return, the reductions, the credit and the forecast', () => {
    const sut = CustomerAccount.opened(CODE);

    sut.decideReturn(0, request({ forecast: FORECAST }), facts(sut), context());

    expect(sut.releaseEvents()).toEqual([
      new ReturnDecided(
        CODE,
        'اصغر',
        {
          reference: 'ret-7811',
          number: '7811',
          invoiceReference: 'inv-10412',
          invoiceNumber: '10412',
        },
        [
          {
            source: PROFORMA,
            documentNumber: '1405090801',
            title: 'قسط 1 فاکتور 10412',
            amount: '7000000',
          },
          {
            source: PROFORMA,
            documentNumber: '1405090801',
            title: 'قسط 2 فاکتور 10412',
            amount: '7000000',
          },
        ],
        '6000000',
        { amount: '20000000', date: '2027-03-01' },
      ),
    ]);
  });

  it('gives no credit when the invoice owes at least the return', () => {
    const sut = CustomerAccount.opened(CODE);

    sut.decideReturn(
      0,
      request({
        expectedAmount: 5_000_000n,
        rows: [{ obligationId: 'ob-1', amount: 5_000_000n }],
      }),
      facts(sut, { part: part({ amount: 5_000_000n }) }),
      context(),
    );

    expect(sut.activeSettlements().map((each) => each.kind)).toEqual([
      'return',
    ]);
    expect(sut.creditBalance()).toBe(0n);
  });

  it('is all credit when the invoice is paid', () => {
    const sut = CustomerAccount.opened(CODE);
    pay(sut, 'receipt', 'ob-1', 7_000_000n);
    pay(sut, 'receipt', 'ob-2', 7_000_000n);

    const decision = sut.decideReturn(
      3,
      request({ rows: [] }),
      facts(sut),
      context(),
    );

    expect([decision.reduction, decision.credit]).toEqual([0n, 20_000_000n]);
    expect(sut.creditBalance()).toBe(20_000_000n);
  });

  it.each([
    [[{ obligationId: 'ob-1', amount: 5_000_000n }]],
    [[{ obligationId: 'ob-2', amount: 5_000_000n }]],
    [
      [
        { obligationId: 'ob-1', amount: 1n },
        { obligationId: 'ob-2', amount: 4_999_999n },
      ],
    ],
  ])('adds up to the return whichever rows are picked: %o', (rows) => {
    const sut = CustomerAccount.opened(CODE);
    pay(sut, 'receipt', 'ob-1', 2_000_000n);
    pay(sut, 'receipt', 'ob-2', 2_000_000n);

    const decision = sut.decideReturn(
      3,
      request({ expectedAmount: 5_000_000n, rows }),
      facts(sut, { part: part({ amount: 5_000_000n }) }),
      context(),
    );

    expect([decision.reduction, decision.credit]).toEqual([5_000_000n, 0n]);
    expect(settledOn(sut, 'ob-1') + settledOn(sut, 'ob-2')).toBe(9_000_000n);
  });

  it('settles an invoice without a pro-forma through its own terms', () => {
    const sut = CustomerAccount.opened(CODE);

    const decision = sut.decideReturn(
      0,
      request(),
      facts(sut, {
        part: UNLINKED,
        document: document(sut, { source: INVOICE, documentNumber: '10412' }),
        proforma: null,
      }),
      context(),
    );

    expect(decision.proformaReference).toBeNull();
    expect(sut.settledOn({ source: INVOICE, obligationId: 'ob-1' })).toBe(
      7_000_000n,
    );
  });

  it('changes no receipt’s amounts', () => {
    const sut = CustomerAccount.opened(CODE);
    pay(sut, 'receipt', 'ob-1', 3_000_000n);
    const before = sut.receiptAmounts('rcp-520-1', 30_000_000n, false);

    sut.decideReturn(
      2,
      request({
        rows: [
          { obligationId: 'ob-1', amount: 4_000_000n },
          { obligationId: 'ob-2', amount: 7_000_000n },
        ],
      }),
      facts(sut),
      context(),
    );

    expect(sut.receiptAmounts('rcp-520-1', 30_000_000n, false)).toEqual(before);
  });

  it('sees what an earlier return left owing on the same invoice', () => {
    const { account: sut } = decided({
      expectedAmount: 20_000_000n,
    });

    const second = sut.decideReturn(
      1,
      request({
        partReference: 'ret-7812',
        expectedAmount: 10_000_000n,
        rows: [],
      }),
      facts(sut, { part: SECOND }),
      context(),
    );

    expect([second.reduction, second.credit]).toEqual([0n, 10_000_000n]);
  });

  describe('refused, changing nothing', () => {
    const elsewhere: ActiveSettlement = {
      id: 'elsewhere',
      kind: 'allocation',
      accountDetailCode: '02/1/001',
      source: PROFORMA,
      obligationId: 'ob-prepayment',
      amount: 1n,
      receiptReference: 'rcp-9',
      awaitedBounces: [],
      returnDecisionId: null,
      at: NOW,
    };
    const byCheque: ActiveSettlement = {
      ...elsewhere,
      accountDetailCode: CODE,
      obligationId: 'ob-1',
      receiptReference: 'chq-1',
    };
    const bounceOf = (reference: string) =>
      reference === 'chq-1'
        ? { reference: 'mv-3', on: CalendarDate.fromString('2027-01-05') }
        : null;

    type Broken = {
      version?: number;
      ask?: Partial<ReturnDecisionRequest>;
      found?: (account: CustomerAccount) => Partial<ReturnDecisionFacts>;
    };
    const inDocument = (overrides: Partial<ReturnDocument>) => ({
      found: (account: CustomerAccount) => ({
        document: document(account, overrides),
      }),
    });
    const holding = (overrides: Partial<ReturnPart>) => ({
      found: () => ({ part: part(overrides) }),
    });

    // In the contract's order: each case also breaks a later check, so it
    // passes only when its own comes first.
    const LATE: Broken['ask'] = { rows: [{ obligationId: 'no', amount: 0n }] };
    it.each<[string, Broken, new (...args: never[]) => Error]>([
      [
        'a stale version',
        { version: 3, found: () => ({ part: null }) },
        CustomerAccountChanged,
      ],
      [
        'a return the sales data does not hold',
        { found: () => ({ part: null }), ask: { expectedAmount: 1n } },
        ReturnNotFound,
      ],
      [
        'a return dated before the start',
        {
          ...holding({ date: CalendarDate.fromString('2026-09-30') }),
          ask: { expectedAmount: 1n },
        },
        ReturnNotFound,
      ],
      [
        'another customer’s return',
        {
          ...holding({ customer: { detailCode: '02/1/001', name: 'آرین' } }),
          ask: { expectedAmount: 1n },
        },
        ReturnNotFound,
      ],
      [
        'a return of a customer with no detail code',
        holding({ customer: null }),
        ReturnNotFound,
      ],
      [
        'another amount than the one seen',
        { ...holding({ invoice: null }), ask: { expectedAmount: 1n } },
        ReturnAmountChanged,
      ],
      [
        'an invoice dated before the start',
        {
          found: () => ({
            part: part({
              invoice: {
                reference: 'inv-1',
                number: '1',
                date: CalendarDate.fromString('2026-09-30'),
              },
            }),
            document: null,
          }),
        },
        ReturnBeforeStart,
      ],
      [
        'no invoice',
        { found: () => ({ part: part({ invoice: null }), document: null }) },
        ReturnBeforeStart,
      ],
      [
        'an invoice not converted',
        { found: () => ({ document: null }), ask: LATE },
        ReturnInvoiceNotConverted,
      ],
      [
        'an invoice without a pro-forma and without terms',
        { found: () => ({ part: UNLINKED, document: null }), ask: LATE },
        ReturnInvoiceWithoutTerms,
      ],
      [
        'a document now another customer’s',
        {
          found: (account) => ({
            document: document(account, {
              customerDetailCode: '02/1/001',
              settled: settledBy(account, [elsewhere]),
            }),
          }),
        },
        ObligationOfAnotherCustomer,
      ],
      [
        'a pro-forma settled from another account',
        {
          found: (account) => ({
            document: document(account, {
              settled: settledBy(account, [elsewhere, byCheque]),
              bounceOf,
            }),
          }),
        },
        ProformaSettledFromAnotherAccount,
      ],
      [
        'a bounced cheque of the invoice undecided',
        {
          found: (account) => ({
            document: document(account, {
              settled: settledBy(account, [byCheque]),
              bounceOf,
            }),
          }),
          ask: LATE,
        },
        ReturnChequeUndecided,
      ],
      [
        'a row on no obligation of the invoice',
        { ask: LATE },
        ObligationNotFound,
      ],
      [
        'a row of 0',
        {
          ask: {
            rows: [
              { obligationId: 'ob-1', amount: 0n },
              { obligationId: 'ob-2', amount: 7_000_001n },
            ],
          },
        },
        SettlementAmountZero,
      ],
      [
        'more on an obligation than it still owes',
        { ask: { rows: [{ obligationId: 'ob-1', amount: 7_000_001n }] } },
        ObligationAmountExceeded,
      ],
      [
        'the same obligation’s rows together above what it owes',
        {
          ask: {
            rows: [
              { obligationId: 'ob-1', amount: 7_000_000n },
              { obligationId: 'ob-1', amount: 7_000_000n },
            ],
          },
        },
        ObligationAmountExceeded,
      ],
      [
        'reductions that do not add up',
        {
          ask: {
            rows: [{ obligationId: 'ob-1', amount: 7_000_000n }],
            forecast: { ...FORECAST, amount: 0n },
          },
          ...inDocument({}),
        },
        ReturnReductionMismatch,
      ],
      [
        'a forecast on a pro-forma not approved',
        {
          ask: { forecast: { ...FORECAST, expectedProformaVersion: 1 } },
          found: () => ({ proforma: { approved: false, version: 4 } }),
        },
        ProformaNotApproved,
      ],
      [
        'a forecast on a pro-forma changed meanwhile',
        {
          ask: {
            forecast: { ...FORECAST, expectedProformaVersion: 1, amount: 0n },
          },
        },
        ProformaChanged,
      ],
      [
        'a forecast of 0',
        {
          ask: {
            forecast: {
              ...FORECAST,
              amount: 0n,
              date: CalendarDate.fromString('2027-01-09'),
            },
          },
        },
        ReturnForecastAmountInvalid,
      ],
      [
        'a forecast above the return',
        { ask: { forecast: { ...FORECAST, amount: 20_000_001n } } },
        ReturnForecastAmountInvalid,
      ],
      [
        'a forecast dated before the return',
        {
          ask: {
            forecast: {
              ...FORECAST,
              date: CalendarDate.fromString('2027-01-09'),
            },
          },
        },
        ReturnForecastBeforeReturn,
      ],
    ])('%s', (_case, broken, refusal) => {
      const sut = CustomerAccount.opened(CODE);
      const before = state(sut);

      expect(() =>
        sut.decideReturn(
          broken.version ?? 0,
          request(broken.ask),
          facts(sut, broken.found?.(sut)),
          context(),
        ),
      ).toThrow(refusal);

      expect(state(sut)).toEqual(before);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('a return already decided, before looking at its invoice', () => {
      const { account: sut } = decided();
      const before = state(sut);

      expect(() =>
        sut.decideReturn(
          1,
          request(),
          facts(sut, { part: part({ invoice: null }) }),
          context(),
        ),
      ).toThrow(ReturnAlreadyDecided);

      expect(state(sut)).toEqual(before);
    });

    it('a forecast for an invoice without a pro-forma', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.decideReturn(
          0,
          request({ forecast: FORECAST }),
          facts(sut, {
            part: UNLINKED,
            document: document(sut, { source: INVOICE }),
            proforma: null,
          }),
          context(),
        ),
      ).toThrow(ProformaNotApproved);
    });

    it('an invoice’s own terms settled from another account, or a row on none of them', () => {
      const sut = CustomerAccount.opened(CODE);
      const own = (settled: SettledObligations) =>
        facts(sut, {
          part: UNLINKED,
          document: document(sut, { source: INVOICE, settled }),
          proforma: null,
        });

      expect(() =>
        sut.decideReturn(
          0,
          request(),
          own(settledBy(sut, [{ ...elsewhere, source: INVOICE }])),
          context(),
        ),
      ).toThrow(InvoiceSettledFromAnotherAccount);
      expect(() =>
        sut.decideReturn(0, request(LATE), own(settledBy(sut)), context()),
      ).toThrow(InvoiceObligationNotFound);
    });

    it('names what the reductions must add up to', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.decideReturn(0, request({ rows: [] }), facts(sut), context()),
      ).toThrow(
        expect.objectContaining({
          required: 14_000_000n,
        }) as ReturnReductionMismatch,
      );
    });
  });

  it('allows a cheque of the invoice whose collection is awaited', () => {
    const sut = CustomerAccount.opened(CODE);
    const awaited: ActiveSettlement = {
      id: 'by-cheque',
      kind: 'allocation',
      accountDetailCode: CODE,
      source: PROFORMA,
      obligationId: 'ob-1',
      amount: 7_000_000n,
      receiptReference: 'chq-1',
      awaitedBounces: ['mv-3'],
      returnDecisionId: null,
      at: NOW,
    };

    const decision = sut.decideReturn(
      0,
      request({ rows: [{ obligationId: 'ob-2', amount: 7_000_000n }] }),
      facts(sut, {
        document: document(sut, {
          settled: settledBy(sut, [awaited]),
          bounceOf: () => ({
            reference: 'mv-3',
            on: CalendarDate.fromString('2027-01-05'),
          }),
        }),
      }),
      context(),
    );

    expect(decision.credit).toBe(13_000_000n);
  });

  it('refuses settlements read without the lock, as a bug', () => {
    const sut = CustomerAccount.opened(CODE);

    expect(() =>
      sut.decideReturn(
        0,
        request(),
        facts(sut, {
          document: document(sut, { settled: SettledObligations.of([]) }),
        }),
        context(),
      ),
    ).toThrow(/lock/);
  });
});

describe('undoing a return decision', () => {
  it('reverses all of it with one reason, in one write, and keeps it', () => {
    const { account: sut, decision } = decided();

    const undone = sut.undoReturn(
      1,
      decision.id,
      '  اشتباه  ',
      undoFacts(),
      context(LATER),
    );

    expect(sut.version()).toBe(2);
    expect(sut.activeSettlements()).toEqual([]);
    const undo = {
      by: { userId: 'user-8', name: 'کریمی' },
      at: LATER,
      reason: 'اشتباه',
      version: 2,
    };
    expect(sut.settlements().map((each) => each.undo)).toEqual([
      undo,
      undo,
      undo,
    ]);
    expect(sut.creditBalance()).toBe(0n);
    expect(settledOn(sut, 'ob-1')).toBe(0n);
    expect(undone).toMatchObject({
      id: decision.id,
      inForce: false,
      undo: { reason: 'اشتباه', version: 2 },
    });
    expect(sut.returnDecisions()).toEqual([undone]);
  });

  it('writes one history entry and one event', () => {
    const { account: sut, decision } = decided();

    sut.undoReturn(1, decision.id, 'اشتباه', undoFacts(), context(LATER));

    expect(
      sut
        .entries()
        .slice(1)
        .map((entry) => [
          entry.action,
          entry.version,
          entry.reason,
          entry.amount,
          entry.returnDecisionId,
        ]),
    ).toEqual([['undo-return', 2, 'اشتباه', 20_000_000n, decision.id]]);
    expect(sut.releaseEvents()).toEqual([
      new ReturnDecisionUndone(CODE, 'اصغر', 'اشتباه', {
        reference: 'ret-7811',
        number: '7811',
        invoiceReference: 'inv-10412',
        invoiceNumber: '10412',
      }),
    ]);
  });

  it('works on a return the sales data no longer holds, named by reference', () => {
    const { account: sut, decision } = decided();

    sut.undoReturn(
      1,
      decision.id,
      'اشتباه',
      undoFacts({ part: null }),
      context(),
    );

    expect(sut.releaseEvents()).toEqual([
      expect.objectContaining({
        salesReturn: {
          reference: 'ret-7811',
          number: null,
          invoiceReference: 'inv-10412',
          invoiceNumber: null,
        },
      }),
    ]);
  });

  it('lets the return be decided again', () => {
    const { account: sut, decision } = decided();
    sut.undoReturn(1, decision.id, 'اشتباه', undoFacts(), context());

    const again = sut.decideReturn(2, request(), facts(sut), context(LATER));

    expect(sut.returnDecisions().map((each) => each.inForce)).toEqual([
      false,
      true,
    ]);
    expect(again.id).not.toBe(decision.id);
    expect(sut.creditBalance()).toBe(6_000_000n);
  });

  it('flags the second of two returns when the first is undone after it gave credit', () => {
    const { account: sut, decision: first } = decided();
    const second = sut.decideReturn(
      1,
      request({
        partReference: 'ret-7812',
        expectedAmount: 10_000_000n,
        rows: [],
      }),
      facts(sut, { part: SECOND }),
      context(),
    );
    const flags = () =>
      returnPartFlags(
        SECOND,
        second,
        START,
        ['ob-1', 'ob-2'].reduce(
          (total, id) => total + stillOwed(7_000_000n, settledOn(sut, id)),
          0n,
        ),
      );
    expect(flags()).toEqual([]);

    sut.undoReturn(2, first.id, 'اشتباه', undoFacts(), context());

    expect(flags()).toEqual(['return-mismatch']);
    expect(sut.creditBalance()).toBe(10_000_000n);
  });

  it('changes nothing with 1 Rial of its credit spent', () => {
    const sut = CustomerAccount.opened(CODE);
    const decision = sut.decideReturn(
      0,
      request({ rows: BOTH }),
      facts(sut),
      context(),
    );
    sut.spendCredit(
      1,
      [
        {
          target: {
            found: 'obligation',
            obligation: {
              source: PROFORMA,
              documentNumber: '1405090801',
              obligationId: 'ob-prepayment',
              title: 'پیش‌پرداخت',
              kind: 'firm',
              active: true,
              amount: 30_000_000n,
              customerDetailCode: CODE,
              settled: settledBy(sut),
            },
          },
          amount: 1n,
        },
      ],
      context(),
    );
    const before = state(sut);

    expect(() =>
      sut.undoReturn(2, decision.id, 'اشتباه', undoFacts(), context()),
    ).toThrow(CreditAlreadySpent);

    expect(state(sut)).toEqual(before);
  });

  describe('refused, in the contract’s order', () => {
    const CHANGED = {
      proforma: { expectedVersion: 5, version: 6 },
      forecastConverted: true,
    };
    const CURRENT = {
      proforma: { expectedVersion: 6, version: 6 },
      forecastConverted: true,
    };

    it.each<
      [
        string,
        number,
        string | null,
        string | null,
        Partial<ReturnDecisionUndoFacts>,
        new (...args: never[]) => Error,
      ]
    >([
      ['a stale version', 0, 'no', null, CHANGED, CustomerAccountChanged],
      [
        'a decision the account has not',
        1,
        'no',
        null,
        CHANGED,
        ReturnDecisionNotFound,
      ],
      [
        'a pro-forma changed meanwhile',
        1,
        null,
        null,
        CHANGED,
        ProformaChanged,
      ],
      [
        'a pro-forma’s version not given',
        1,
        null,
        null,
        { proforma: { expectedVersion: null, version: 6 } },
        ProformaChanged,
      ],
      ['no reason', 1, null, ' ', CURRENT, ReasonRequired],
      [
        'its forecast converted',
        1,
        null,
        'اشتباه',
        CURRENT,
        ReturnedForecastConverted,
      ],
    ])('%s', (_case, version, id, reason, found, refusal) => {
      const { account: sut, decision } = decided({ forecast: FORECAST });
      const before = state(sut);

      expect(() =>
        sut.undoReturn(
          version,
          id ?? decision.id,
          reason,
          undoFacts(found),
          context(),
        ),
      ).toThrow(refusal);

      expect(state(sut)).toEqual(before);
    });

    it('already undone, before the reason', () => {
      const { account: sut, decision } = decided();
      sut.undoReturn(1, decision.id, 'اشتباه', undoFacts(), context());

      expect(() =>
        sut.undoReturn(2, decision.id, null, undoFacts(), context()),
      ).toThrow(SettlementAlreadyUndone);
    });

    it('its credit spent, before its forecast converted', () => {
      const { account: sut, decision } = decided({ forecast: FORECAST });
      sut.undoReturn(
        1,
        decision.id,
        'اشتباه',
        undoFacts({ proforma: { expectedVersion: 5, version: 5 } }),
        context(),
      );
      const again = sut.decideReturn(
        2,
        request({ forecast: FORECAST }),
        facts(sut, {
          document: document(sut, { settled: settledBy(sut) }),
        }),
        context(),
      );
      // Nothing else owes, so the credit goes on another obligation.
      sut.spendCredit(
        3,
        [
          {
            target: {
              found: 'obligation',
              obligation: {
                source: PROFORMA,
                documentNumber: '1405090801',
                obligationId: 'ob-prepayment',
                title: 'پیش‌پرداخت',
                kind: 'firm',
                active: true,
                amount: 30_000_000n,
                customerDetailCode: CODE,
                settled: settledBy(sut),
              },
            },
            amount: 6_000_000n,
          },
        ],
        context(),
      );

      expect(() =>
        sut.undoReturn(4, again.id, 'اشتباه', undoFacts(CURRENT), context()),
      ).toThrow(CreditAlreadySpent);
    });

    it('a forecast’s pro-forma not looked up, as a bug', () => {
      const { account: sut, decision } = decided({ forecast: FORECAST });

      expect(() =>
        sut.undoReturn(1, decision.id, 'اشتباه', undoFacts(), context()),
      ).toThrow(/pro-forma/);
    });
  });

  it.each(UNDOABLE_SETTLEMENT_KINDS)(
    'is never reached by the undo of a single %s',
    (kind) => {
      const { account: sut } = decided();

      for (const settlement of sut.activeSettlements()) {
        expect(() =>
          sut.undoSettlement(1, kind, settlement.id, 'دلیل', context(), {
            receipt: () => {
              throw new Error('not described');
            },
            obligation: () => {
              throw new Error('not described');
            },
          }),
        ).toThrow(SettlementNotFound);
      }
      expect(sut.version()).toBe(1);
    },
  );
});

/** The account as its repository keeps it. */
function stored(account: CustomerAccount) {
  return {
    detailCode: CODE,
    openingCredit: 0n,
    version: account.version(),
    settlements: account.settlements(),
    triageDecisions: [],
    chequeWaits: [],
    returnDecisions: account.returnDecisions(),
    entries: account.entries(),
  };
}

describe('an account stored with return decisions', () => {
  it('reads back equal, and tells what was decided and undone since', () => {
    const { account, decision } = decided({ forecast: FORECAST });
    const sut = CustomerAccount.fromPersistence(stored(account));
    expect(state(sut)).toEqual(state(account));

    sut.undoReturn(
      1,
      decision.id,
      'اشتباه',
      undoFacts({ proforma: { expectedVersion: 5, version: 5 } }),
      context(),
    );
    const again = sut.decideReturn(2, request(), facts(sut), context());

    expect(sut.returnDecisionsSinceLoad()).toEqual([again]);
    expect(sut.returnDecisionsUndoneSinceLoad().map((each) => each.id)).toEqual(
      [decision.id],
    );
    expect(sut.settlementsUndoneSinceLoad()).toHaveLength(3);
  });

  it('is refused when a decision’s settlements do not add up to it, or name none', () => {
    const { account } = decided();

    expect(() =>
      CustomerAccount.fromPersistence({
        ...stored(account),
        settlements: account.settlements().slice(1),
      }),
    ).toThrow(/return decision/);
    expect(() =>
      CustomerAccount.fromPersistence({
        ...stored(account),
        returnDecisions: [],
      }),
    ).toThrow(/return decision/);
  });

  it('is refused with one return decided twice at once', () => {
    const { account, decision } = decided();

    expect(() =>
      CustomerAccount.fromPersistence({
        ...stored(account),
        settlements: account.settlements().flatMap((each) => [
          each,
          {
            ...each,
            id: `${each.id}-2`,
            returnDecisionId: 'decision-2',
          },
        ]),
        returnDecisions: [decision, { ...decision, id: 'decision-2' }],
      }),
    ).toThrow(/twice/);
  });
});
