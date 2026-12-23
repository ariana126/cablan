import { ConversionFirmAmountZero } from '../exceptions/conversion-firm-amount-zero.exception';
import { ConversionFirmTotalMismatch } from '../exceptions/conversion-firm-total-mismatch.exception';
import { ConversionForecastBelowZero } from '../exceptions/conversion-forecast-below-zero.exception';
import { ConversionRowsInvalid } from '../exceptions/conversion-rows-invalid.exception';
import { ConversionShrinkTotalMismatch } from '../exceptions/conversion-shrink-total-mismatch.exception';
import { SettlementDueDateBeforeProforma } from '../exceptions/settlement-due-date-before-proforma.exception';
import { CalendarDate } from './calendar-date.vo';
import {
  assessConversionRequest,
  ConversionProposal,
  ConversionRequest,
  ForecastStanding,
  proposeConversion,
} from './conversion-proposal';
import { DeliverySchedule } from './delivery-schedule';
import { SettlementTerm, TermAmount, TermDue } from './settlement-term';
import { SettlementTerms } from './settlement-terms';

// The BRD's example (design §5.2) on the Gherkin's pro-forma 1405090801:
// final amount 100,000,000; a 30,000,000 prepayment 3 days after approval;
// 35,000,000 and the rest 30 and 60 days after the invoice of delivery 1.
const APPROVED_ON = date('2026-12-03'); // 1405/09/12
const PROFORMA_DATE = date('2026-11-29'); // 1405/09/08
const DELIVERY_1 = date('2026-12-26'); // 1405/10/05
const INVOICE_10347 = date('2026-12-23'); // 1405/10/02
const INVOICE_10412 = date('2026-12-29'); // 1405/10/08

function date(value: string): CalendarDate {
  return CalendarDate.fromString(value);
}

function term(
  prepayment: boolean,
  amount: TermAmount,
  due: TermDue,
): SettlementTerm {
  return SettlementTerm.of({
    prepayment,
    amount,
    methods: [prepayment ? 'cash' : 'cheque'],
    due,
  });
}

const BRD_TERMS = SettlementTerms.of([
  term(
    true,
    { kind: 'fixed', rials: 30_000_000n },
    { basis: 'after-approval', days: 3 },
  ),
  term(
    false,
    { kind: 'fixed', rials: 35_000_000n },
    { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
  ),
  term(
    false,
    { kind: 'remainder' },
    { basis: 'after-invoice', days: 60, deliveryNumber: 1 },
  ),
]);

const SCHEDULE = DeliverySchedule.of([
  { number: 1, date: DELIVERY_1, note: null },
]);

function forecast(
  termPosition: number,
  amount: bigint,
  dueDate: string,
): ForecastStanding {
  return {
    id: `forecast-${termPosition}`,
    termPosition,
    termTitle: `قسط ${termPosition}`,
    amount,
    dueDate: date(dueDate),
    returnDecisionId: null,
  };
}

const FULL_FORECASTS = [
  forecast(1, 35_000_000n, '2027-01-25'),
  forecast(2, 35_000_000n, '2027-02-24'),
];

function propose(
  overrides: {
    terms?: SettlementTerms;
    finalAmount?: bigint;
    invoiceDate?: CalendarDate;
    invoiceAmount?: bigint;
    shareUsed?: bigint;
    forecasts?: ForecastStanding[];
  } = {},
): ConversionProposal {
  const terms = overrides.terms ?? BRD_TERMS;
  return proposeConversion({
    settlement: terms.resolve(
      overrides.finalAmount ?? 100_000_000n,
      APPROVED_ON,
      SCHEDULE,
    ),
    approvalDate: APPROVED_ON,
    invoice: {
      date: overrides.invoiceDate ?? INVOICE_10347,
      amount: overrides.invoiceAmount ?? 20_000_000n,
    },
    shareUsed: overrides.shareUsed ?? 0n,
    activeForecasts: overrides.forecasts ?? FULL_FORECASTS,
  });
}

/** What the dialog shows of the firm rows: title, amount, due date. */
function firmOf(proposal: ConversionProposal) {
  return proposal.firm.map((row) => [
    row.termTitle,
    row.amount,
    row.dueDate.asString(),
  ]);
}

/** What the dialog shows of the shrinks: title, current, after, date. */
function shrinksOf(proposal: ConversionProposal) {
  return proposal.shrinks.map((row) => [
    row.termTitle,
    row.currentAmount,
    row.remainingAmount,
    row.remainderDueDate.asString(),
  ]);
}

describe('proposeConversion', () => {
  it('deducts the prepayment share and splits the rest by the installments, due from the invoice date (the BRD example)', () => {
    const proposal = propose();

    expect(proposal.prepaymentShare).toBe(6_000_000n);
    expect(proposal.prepaymentShareLeft).toBe(30_000_000n);
    expect(proposal.convertible).toBe(14_000_000n);
    expect(firmOf(proposal)).toEqual([
      ['قسط 1', 7_000_000n, '2027-01-22'],
      ['قسط 2', 7_000_000n, '2027-02-21'],
    ]);
    expect(proposal.firm.map((row) => row.methods)).toEqual([
      ['cheque'],
      ['cheque'],
    ]);
    expect(proposal.firm.map((row) => row.termPosition)).toEqual([1, 2]);
  });

  it('shrinks each installment’s forecast by its firm amount, its date kept', () => {
    const proposal = propose();

    expect(shrinksOf(proposal)).toEqual([
      ['قسط 1', 35_000_000n, 28_000_000n, '2027-01-25'],
      ['قسط 2', 35_000_000n, 28_000_000n, '2027-02-24'],
    ]);
    expect(proposal.shrinks.map((row) => row.shrink)).toEqual([
      7_000_000n,
      7_000_000n,
    ]);
    expect(proposal.shrinkTotal).toBe(14_000_000n);
    expect(proposal.surplus).toBe(0n);
  });

  it('shrinks returned forecasts after the instalments’, in the order given, whatever term they stand beside', () => {
    const returnedForecast = (id: string): ForecastStanding => ({
      ...forecast(1, 4_000_000n, '2027-03-10'),
      id,
      termTitle: id,
      returnDecisionId: id,
    });
    const forecasts = [
      returnedForecast('d-1'),
      returnedForecast('d-2'),
      forecast(2, 6_000_000n, '2027-02-24'),
      forecast(1, 3_000_000n, '2027-01-25'),
    ];

    const proposal = propose({ forecasts });

    expect(proposal.shrinks.map((row) => [row.termTitle, row.shrink])).toEqual([
      ['قسط 1', 3_000_000n],
      ['قسط 2', 6_000_000n],
      ['d-1', 4_000_000n],
      ['d-2', 1_000_000n],
    ]);
  });

  it('counts the prepayment share an earlier conversion used', () => {
    const proposal = propose({
      invoiceDate: INVOICE_10412,
      invoiceAmount: 48_000_000n,
      shareUsed: 6_000_000n,
      forecasts: [
        forecast(1, 28_000_000n, '2027-01-25'),
        forecast(2, 28_000_000n, '2027-02-24'),
      ],
    });

    expect(proposal.prepaymentShare).toBe(14_400_000n);
    expect(proposal.prepaymentShareLeft).toBe(24_000_000n);
    expect(firmOf(proposal)).toEqual([
      ['قسط 1', 16_800_000n, '2027-01-28'],
      ['قسط 2', 16_800_000n, '2027-02-27'],
    ]);
    expect(shrinksOf(proposal)).toEqual([
      ['قسط 1', 28_000_000n, 11_200_000n, '2027-01-25'],
      ['قسط 2', 28_000_000n, 11_200_000n, '2027-02-24'],
    ]);
  });

  it('caps the share at what is left of the prepayment', () => {
    const proposal = propose({ shareUsed: 28_000_000n });

    expect(proposal.prepaymentShare).toBe(2_000_000n);
    expect(proposal.convertible).toBe(18_000_000n);
  });

  it('spreads an invoice entirely over the installments once the share is used up, the whole of it surplus with no forecast left', () => {
    const proposal = propose({ shareUsed: 30_000_000n, forecasts: [] });

    expect(proposal.prepaymentShare).toBe(0n);
    expect(proposal.prepaymentShareLeft).toBe(0n);
    expect(firmOf(proposal)).toEqual([
      ['قسط 1', 10_000_000n, '2027-01-22'],
      ['قسط 2', 10_000_000n, '2027-02-21'],
    ]);
    expect(proposal.shrinks).toEqual([]);
    expect(proposal.shrinkTotal).toBe(0n);
    expect(proposal.surplus).toBe(20_000_000n);
  });

  it('makes firm what no forecast can absorb its surplus, every forecast shrunk to zero', () => {
    const proposal = propose({ invoiceAmount: 120_000_000n });

    expect(proposal.prepaymentShare).toBe(30_000_000n);
    expect(firmOf(proposal)).toEqual([
      ['قسط 1', 45_000_000n, '2027-01-22'],
      ['قسط 2', 45_000_000n, '2027-02-21'],
    ]);
    expect(shrinksOf(proposal)).toEqual([
      ['قسط 1', 35_000_000n, 0n, '2027-01-25'],
      ['قسط 2', 35_000_000n, 0n, '2027-02-24'],
    ]);
    expect(proposal.shrinkTotal).toBe(70_000_000n);
    expect(proposal.surplus).toBe(20_000_000n);
  });

  it('passes what a term’s forecast cannot absorb to the other forecasts, in term order', () => {
    const proposal = propose({
      forecasts: [
        forecast(1, 1_000_000n, '2027-01-25'),
        forecast(2, 35_000_000n, '2027-02-24'),
      ],
    });

    expect(proposal.shrinks.map((row) => row.shrink)).toEqual([
      1_000_000n,
      13_000_000n,
    ]);
    expect(proposal.shrinkTotal).toBe(14_000_000n);
    expect(proposal.surplus).toBe(0n);
  });

  it('adds the rounding remainder to the last installment', () => {
    const proposal = propose({ invoiceAmount: 10_000_001n });

    expect(proposal.prepaymentShare).toBe(3_000_000n);
    expect(firmOf(proposal).map(([, amount]) => amount)).toEqual([
      3_500_000n,
      3_500_001n,
    ]);
  });

  it('makes no row of an installment whose share rounds to zero', () => {
    const proposal = propose({
      terms: SettlementTerms.of([
        term(
          true,
          { kind: 'fixed', rials: 30_000_000n },
          { basis: 'after-approval', days: 3 },
        ),
        term(
          false,
          { kind: 'fixed', rials: 1n },
          { basis: 'after-approval', days: 10 },
        ),
        term(
          false,
          { kind: 'remainder' },
          { basis: 'after-invoice', days: 60, deliveryNumber: 1 },
        ),
      ]),
    });

    expect(firmOf(proposal)).toEqual([['قسط 2', 14_000_000n, '2027-02-21']]);
  });

  it('dates a fixed-date installment on its date and an after-approval one from the approval date', () => {
    const proposal = propose({
      terms: SettlementTerms.of([
        term(
          true,
          { kind: 'fixed', rials: 30_000_000n },
          { basis: 'after-approval', days: 3 },
        ),
        term(
          false,
          { kind: 'fixed', rials: 35_000_000n },
          { basis: 'date', date: date('2027-03-05') },
        ),
        term(
          false,
          { kind: 'remainder' },
          { basis: 'after-approval', days: 90 },
        ),
      ]),
    });

    expect(firmOf(proposal).map((row) => row[2])).toEqual([
      '2027-03-05',
      '2027-03-03',
    ]);
  });

  it('makes the whole convertible amount one row dated the invoice date when every term is a prepayment', () => {
    const proposal = propose({
      terms: SettlementTerms.of([
        term(
          true,
          { kind: 'fixed', rials: 60_000_000n },
          { basis: 'after-approval', days: 3 },
        ),
        term(
          true,
          { kind: 'remainder' },
          { basis: 'after-approval', days: 30 },
        ),
      ]),
      shareUsed: 90_000_000n,
      forecasts: [],
    });

    expect(proposal.prepaymentShare).toBe(10_000_000n);
    expect(firmOf(proposal)).toEqual([
      ['پیش‌پرداخت 2', 10_000_000n, '2026-12-23'],
    ]);
    expect(proposal.firm[0].termPosition).toBe(1);
    expect(proposal.firm[0].methods).toEqual(['cash']);
  });
});

describe('assessConversionRequest', () => {
  const proposal = propose();

  /** The proposal as the dialog opens it, with `changes`. */
  function request(
    changes: Partial<ConversionRequest> = {},
  ): ConversionRequest {
    return {
      firm: proposal.firm.map((row) => ({
        termPosition: row.termPosition,
        amount: row.amount,
        dueDate: row.dueDate,
      })),
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: row.shrink,
        remainderDueDate: row.remainderDueDate,
      })),
      ...changes,
    };
  }

  function assess(changes: Partial<ConversionRequest>) {
    return () =>
      assessConversionRequest(proposal, request(changes), PROFORMA_DATE, 'r');
  }

  it('accepts the proposal unchanged, as not differing from it', () => {
    const assessed = assessConversionRequest(
      proposal,
      request(),
      PROFORMA_DATE,
      'r',
    );

    expect(assessed.differsFromProposal).toBe(false);
    expect(
      assessed.shrinks.map((row) => [row.obligationId, row.shrink]),
    ).toEqual([
      ['forecast-1', 7_000_000n],
      ['forecast-2', 7_000_000n],
    ]);
  });

  it.each([
    [
      'a firm amount',
      {
        firm: firm(
          [1, 10_000_000n, '2027-01-22'],
          [2, 4_000_000n, '2027-02-21'],
        ),
      },
    ],
    [
      'a firm due date',
      {
        firm: firm(
          [1, 7_000_000n, '2027-01-30'],
          [2, 7_000_000n, '2027-02-21'],
        ),
      },
    ],
    [
      'the shrinks’ distribution',
      {
        shrinks: shrinks(
          ['forecast-1', 0n, '2027-01-25'],
          ['forecast-2', 14_000_000n, '2027-02-24'],
        ),
      },
    ],
    [
      'a remainder date',
      {
        shrinks: shrinks(
          ['forecast-1', 7_000_000n, '2027-01-25'],
          ['forecast-2', 7_000_000n, '2027-03-11'],
        ),
      },
    ],
  ])('tells a changed %s as differing', (_case, changes) => {
    expect(
      assessConversionRequest(proposal, request(changes), PROFORMA_DATE, 'r')
        .differsFromProposal,
    ).toBe(true);
  });

  it('shrinks an active forecast left out by nothing, its date kept', () => {
    const assessed = assessConversionRequest(
      proposal,
      request({ shrinks: shrinks(['forecast-2', 14_000_000n, '2027-02-24']) }),
      PROFORMA_DATE,
      'r',
    );

    expect(
      assessed.shrinks.map((row) => [
        row.obligationId,
        row.shrink,
        row.remainderDueDate.asString(),
      ]),
    ).toEqual([
      ['forecast-1', 0n, '2027-01-25'],
      ['forecast-2', 14_000_000n, '2027-02-24'],
    ]);
    expect(assessed.differsFromProposal).toBe(true);
  });

  it.each([
    [
      'a term position outside the proposal',
      {
        firm: firm(
          [1, 7_000_000n, '2027-01-22'],
          [0, 7_000_000n, '2027-02-21'],
        ),
      },
    ],
    ['a missing term position', { firm: firm([1, 14_000_000n, '2027-01-22']) }],
    [
      'a term position twice',
      {
        firm: firm(
          [1, 7_000_000n, '2027-01-22'],
          [1, 7_000_000n, '2027-02-21'],
        ),
      },
    ],
    [
      'an obligation that is no active forecast',
      { shrinks: shrinks(['firm-0', 14_000_000n, '2027-02-24']) },
    ],
    [
      'an active forecast twice',
      {
        shrinks: shrinks(
          ['forecast-1', 7_000_000n, '2027-01-25'],
          ['forecast-1', 7_000_000n, '2027-01-25'],
        ),
      },
    ],
  ])('refuses %s as invalid rows', (_case, changes) => {
    expect(assess(changes)).toThrow(ConversionRowsInvalid);
  });

  it('refuses a firm amount of zero before anything else about the amounts', () => {
    expect(
      assess({
        firm: firm([1, 14_000_000n, '2026-11-01'], [2, 0n, '2027-02-21']),
      }),
    ).toThrow(ConversionFirmAmountZero);
  });

  it('refuses a firm due date before the pro-forma’s date', () => {
    expect(
      assess({
        firm: firm(
          [1, 7_000_000n, '2026-11-22'],
          [2, 7_000_000n, '2027-02-21'],
        ),
      }),
    ).toThrow(SettlementDueDateBeforeProforma);
  });

  it('refuses a remainder date before the pro-forma’s date', () => {
    expect(
      assess({
        shrinks: shrinks(
          ['forecast-1', 7_000_000n, '2026-11-01'],
          ['forecast-2', 7_000_000n, '2027-02-24'],
        ),
      }),
    ).toThrow(SettlementDueDateBeforeProforma);
  });

  it('refuses firm amounts not adding up to the convertible amount, naming it', () => {
    let refusal: unknown;
    try {
      assess({
        firm: firm(
          [1, 10_000_000n, '2027-01-22'],
          [2, 5_000_000n, '2027-02-21'],
        ),
      })();
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(ConversionFirmTotalMismatch);
    expect((refusal as ConversionFirmTotalMismatch).expected).toBe(14_000_000n);
  });

  it('refuses a forecast shrunk below zero before the shrinks’ total', () => {
    expect(
      assess({
        shrinks: shrinks(
          ['forecast-1', 36_000_000n, '2027-01-25'],
          ['forecast-2', 0n, '2027-02-24'],
        ),
      }),
    ).toThrow(ConversionForecastBelowZero);
  });

  it('refuses shrinks not adding up to the fixed total, naming it', () => {
    let refusal: unknown;
    try {
      assess({
        shrinks: shrinks(
          ['forecast-1', 5_000_000n, '2027-01-25'],
          ['forecast-2', 5_000_000n, '2027-02-24'],
        ),
      })();
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(ConversionShrinkTotalMismatch);
    expect((refusal as ConversionShrinkTotalMismatch).expected).toBe(
      14_000_000n,
    );
  });
});

function firm(...rows: [number, bigint, string][]) {
  return rows.map(([termPosition, amount, dueDate]) => ({
    termPosition,
    amount,
    dueDate: date(dueDate),
  }));
}

function shrinks(...rows: [string, bigint, string][]) {
  return rows.map(([obligationId, shrink, remainderDueDate]) => ({
    obligationId,
    shrink,
    remainderDueDate: date(remainderDueDate),
  }));
}
