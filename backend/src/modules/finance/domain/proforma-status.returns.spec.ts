import { InvoiceReturnDecided } from './exceptions/invoice-return-decided.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ReturnedForecastConverted } from './exceptions/returned-forecast-converted.exception';
import {
  ProformaStatus,
  ProformaStatusState,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { ConversionRequest } from './value/conversion-proposal';
import { DeliverySchedule } from './value/delivery-schedule';
import { LinkedInvoice } from './value/linked-invoice';
import { NOTHING_FREED } from './value/proforma-ending';
import { ProformaSummary } from './value/proforma-summary';
import { SettledObligations } from './value/settled-obligations';
import { SettlementTerm, TermAmount, TermDue } from './value/settlement-term';
import { SettlementTerms } from './value/settlement-terms';

// The Gherkin's pro-forma 1405090801 at 100,000,000 (the BRD's example,
// design §5.2): delivery 1 on 1405/10/05, a 30,000,000 prepayment 3 days
// after approval, then 35,000,000 and the rest 30 and 60 days after the
// invoice of delivery 1; approved on 1405/09/12, "today" 1405/10/10.
const NOW = new Date('2026-12-31T06:30:00.000Z');
const APPROVED_ON = '2026-12-03'; // 1405/09/12
const DELIVERY_1 = '2026-12-26'; // 1405/10/05

function date(value: string): CalendarDate {
  return CalendarDate.fromString(value);
}

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405090801',
    date: date('2026-11-29'),
    validUntil: date('2026-12-11'),
    customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
    finalAmount: 100_000_000n,
    paymentTerms: { method: null, description: null },
    ...overrides,
  };
}

function context(
  overrides: Partial<ProformaWriteContext> = {},
): ProformaWriteContext {
  return {
    proforma: proforma(),
    by: { userId: 'user-1', name: 'فرهادی' },
    at: NOW,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: new Set<string>(),
    ...overrides,
  };
}

function at(finalAmount: bigint): ProformaWriteContext {
  return context({ proforma: proforma({ finalAmount }) });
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

function deliveryOne(day: string | null = DELIVERY_1): DeliverySchedule {
  return DeliverySchedule.of([
    { number: 1, date: day === null ? null : date(day), note: 'مرحله اول' },
  ]);
}

function invoice(
  number: string,
  amountForProforma: bigint,
  day = '2026-12-23', // 1405/10/02
): LinkedInvoice {
  return {
    reference: `inv-${number}`,
    number,
    date: date(day),
    proformaReference: 'ref-1',
    amountForProforma,
    totalAmount: amountForProforma,
  };
}

const INVOICE_10347 = invoice('10347', 20_000_000n);

/** The approved pro-forma with the BRD's terms: version 3, events released. */
function approved(): ProformaStatus {
  const sut = ProformaStatus.untouched('ref-1');
  sut.saveDeliveries(0, deliveryOne(), null, context());
  sut.saveTerms(1, BRD_TERMS, null, context());
  sut.approve('awaiting', date(APPROVED_ON), context());
  sut.releaseEvents();
  return sut;
}

/** The proposal for `linked`, as the dialog would send it back unchanged. */
function asProposed(
  sut: ProformaStatus,
  linked: LinkedInvoice,
  finalAmount = 100_000_000n,
): ConversionRequest {
  const proposal = sut.proposeConversion(linked, proforma({ finalAmount }));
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
  };
}

/** Converts `linked` as proposed, or as `change` makes of the proposal. */
function convert(
  sut: ProformaStatus,
  linked: LinkedInvoice,
  ctx = context(),
  change: (request: ConversionRequest) => ConversionRequest = (same) => same,
): void {
  sut.convertInvoice(
    sut.version(),
    linked,
    linked.amountForProforma,
    change(asProposed(sut, linked, ctx.proforma.finalAmount)),
    'دلیل',
    ctx,
  );
}

const RETURNED_ON = '2027-03-10';

/** Return 7811 of 20,000,000, going back to forecast, unless said. */
function returned(decisionId = 'd-1', amount = 20_000_000n) {
  return {
    decisionId,
    returnNumber: decisionId === 'd-1' ? '7811' : '7812',
    amount,
    dueDate: date(RETURNED_ON),
  };
}

/**
 * Design §5.3's pro-forma: invoice 10347 of 20,000,000 converted (forecasts
 * 28,000,000 and 28,000,000 left), all of it returned and put back into
 * forecast. Version 5.
 */
function putBack(): ProformaStatus {
  const sut = approved();
  convert(sut, INVOICE_10347);
  sut.putBackIntoForecast(4, returned(), context());
  sut.releaseEvents();
  return sut;
}

/** The forecasts in the reading order: title, amount, due date. */
function forecasts(sut: ProformaStatus, state: 'active' | 'out' = 'active') {
  return sut
    .obligationsInReadingOrder()
    .filter((each) => each.kind === 'forecast' && each.state === state)
    .map((each) => [each.termTitle, each.amount, each.dueDate.asString()]);
}

const INSTALMENT_1 = ['قسط 1', 28_000_000n, '2027-01-25'];
const INSTALMENT_2 = ['قسط 2', 28_000_000n, '2027-02-24'];
const RETURNED = ['پیش‌بینی مرجوعی 7811', 20_000_000n, RETURNED_ON];

/** Shrinks the returned forecast by `amount` and no instalment's. */
function fromTheReturned(sut: ProformaStatus, amount: bigint) {
  const id = sut
    .obligations()
    .find((each) => each.isActive() && each.returnDecisionId === 'd-1')!
    .id.asString();
  return (request: ConversionRequest): ConversionRequest => ({
    ...request,
    shrinks: request.shrinks.map((row) => ({
      ...row,
      shrink: row.obligationId === id ? amount : 0n,
    })),
  });
}

function state(sut: ProformaStatus): ProformaStatusState {
  return {
    reference: sut.reference(),
    status: sut.status(),
    approvalDate: sut.approvalDate(),
    statusBeforeClosing: sut.statusBeforeClosing(),
    moves: sut.moves(),
    terms: sut.settlementTerms(),
    deliveries: sut.deliveries(),
    obligations: sut.obligations(),
    conversions: sut.conversions(),
  };
}

describe('putting returned goods back into forecast', () => {
  it('adds one forecast of the last instalment’s methods, without an obligations mismatch', () => {
    const sut = putBack();

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
    expect(sut.obligations().at(-1)).toMatchObject({
      termPosition: 2,
      methods: ['cheque'],
      returnDecisionId: 'd-1',
    });
    expect(sut.returnedTotal()).toBe(20_000_000n);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('appends one history entry naming the decision, and records no event: the account’s is the audit entry', () => {
    const sut = approved();
    convert(sut, INVOICE_10347);
    sut.releaseEvents();

    sut.putBackIntoForecast(4, returned(), context());

    expect(sut.version()).toBe(5);
    expect(sut.moves().at(-1)).toEqual({
      move: 'decide-return',
      fromStatus: 'approved',
      toStatus: 'approved',
      by: { userId: 'user-1', name: 'فرهادی' },
      at: NOW,
      reason: null,
      approvalDate: null,
      invoiceReference: null,
      returnDecisionId: 'd-1',
    });
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('takes the last term’s place when there is no instalment', () => {
    const sut = ProformaStatus.untouched('ref-1');
    const allPrepaid = SettlementTerms.of([
      term(
        true,
        { kind: 'fixed', rials: 60_000_000n },
        { basis: 'after-approval', days: 3 },
      ),
      term(true, { kind: 'remainder' }, { basis: 'after-approval', days: 9 }),
    ]);
    sut.saveTerms(0, allPrepaid, null, context());
    sut.approve('awaiting', date(APPROVED_ON), context());
    convert(sut, INVOICE_10347);

    sut.putBackIntoForecast(3, returned(), context());

    expect(sut.obligations().at(-1)).toMatchObject({
      termPosition: 1,
      kind: 'forecast',
      methods: ['cash'],
    });
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('is refused unless approved, then at another version, changing nothing', () => {
    const closed = putBack();
    closed.close('approved', 'دلیل', context(), NOTHING_FREED);
    const sut = putBack();

    expect(() =>
      closed.putBackIntoForecast(1, returned('d-2'), context()),
    ).toThrow(ProformaNotApproved);
    expect(() =>
      sut.putBackIntoForecast(4, returned('d-2'), context()),
    ).toThrow(ProformaChanged);
    expect(sut.version()).toBe(5);
    expect(forecasts(sut)).toHaveLength(3);
  });
});

describe('converting after goods were returned', () => {
  it('takes a later invoice’s share by the same formula and shrinks only the instalments’ forecasts', () => {
    const sut = putBack();

    convert(sut, invoice('10412', 20_000_000n, '2026-12-29'));

    const conversion = sut.activeConversions()[1];
    expect(conversion.prepaymentShare).toBe(6_000_000n);
    expect(
      sut
        .obligations()
        .filter((each) => each.conversionId === conversion.id.asString())
        .map((each) => each.amount),
    ).toEqual([7_000_000n, 7_000_000n]);
    expect(forecasts(sut)).toEqual([
      ['قسط 1', 21_000_000n, '2027-01-25'],
      ['قسط 2', 21_000_000n, '2027-02-24'],
      RETURNED,
    ]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('leaves no forecast and no surplus once everything still to come is invoiced', () => {
    const sut = putBack();

    convert(sut, invoice('10500', 100_000_000n));

    const conversion = sut.activeConversions()[1];
    expect(conversion.prepaymentShare).toBe(24_000_000n);
    expect(conversion.surplus).toBe(0n);
    expect(
      sut
        .obligations()
        .filter((each) => each.conversionId === conversion.id.asString())
        .reduce((total, each) => total + each.amount, 0n),
    ).toBe(76_000_000n);
    expect(forecasts(sut)).toEqual([]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('uses the oldest return’s forecast first, also once a conversion has replaced it', () => {
    const sut = approved();
    convert(sut, INVOICE_10347);
    sut.putBackIntoForecast(4, returned('d-1', 10_000_000n), context());
    sut.putBackIntoForecast(5, returned('d-2', 10_000_000n), context());
    const left = () =>
      ['d-1', 'd-2'].map(
        (id) =>
          sut
            .obligations()
            .find((each) => each.isActive() && each.returnDecisionId === id)
            ?.amount,
      );

    convert(sut, invoice('10500', 83_000_000n)); // 24 share, 59 firm: 56 + 3
    expect(left()).toEqual([7_000_000n, 10_000_000n]);

    convert(sut, invoice('10501', 5_000_000n));
    expect(left()).toEqual([2_000_000n, 10_000_000n]);
  });

  it.each([
    ['shrunk to nothing', 100_000_000n, []],
    [
      'shrunk in part',
      90_000_000n,
      [['پیش‌بینی مرجوعی 7811', 10_000_000n, RETURNED_ON]],
    ],
  ])(
    'gives a returned forecast %s its amount back when that conversion is undone, and no instalment’s more',
    (_case, amount, whileConverted) => {
      const sut = putBack();
      convert(sut, invoice('10500', amount));
      expect(forecasts(sut)).toEqual(whileConverted);

      sut.undoConversion('inv-10500', 6, 'دلیل', '10500', context());

      expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
      expect(
        sut.obligations().filter((each) => each.isReturned()),
      ).toHaveLength(amount === 100_000_000n ? 2 : 3);
      expect(sut.settlementFlags(100_000_000n)).toEqual([]);
    },
  );

  it('gives a returned forecast back what each of two conversions took, undone in the order they were made', () => {
    const sut = putBack();
    convert(sut, invoice('10500', 90_000_000n)); // of the returned 20: 10 left
    convert(sut, invoice('10501', 10_000_000n)); // and then none
    expect(forecasts(sut)).toEqual([]);

    sut.undoConversion('inv-10500', 7, 'دلیل', '10500', context());

    expect(forecasts(sut)).toEqual([
      INSTALMENT_1,
      INSTALMENT_2,
      ['پیش‌بینی مرجوعی 7811', 10_000_000n, RETURNED_ON],
    ]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);

    sut.undoConversion('inv-10501', 8, 'دلیل', '10501', context());

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('says whether its forecast was converted: only while an active conversion took something of it', () => {
    const sut = putBack();
    expect(sut.returnedForecastConverted('d-1')).toBe(false);

    convert(sut, invoice('10412', 20_000_000n));
    expect(sut.returnedForecastConverted('d-1')).toBe(false);

    convert(sut, invoice('10500', 80_000_000n));
    expect(sut.returnedForecastConverted('d-1')).toBe(true);
    expect(sut.returnedForecastConverted('d-2')).toBe(false);

    sut.undoConversion('inv-10500', 7, 'دلیل', '10500', context());
    expect(sut.returnedForecastConverted('d-1')).toBe(false);
  });

  it('is not converted by a conversion that only moved its date', () => {
    const sut = putBack();

    convert(sut, invoice('10412', 20_000_000n), context(), (request) => ({
      ...request,
      shrinks: request.shrinks.map((row, index) =>
        index === 2 ? { ...row, remainderDueDate: date('2027-04-01') } : row,
      ),
    }));

    expect(forecasts(sut).at(-1)).toEqual([
      'پیش‌بینی مرجوعی 7811',
      20_000_000n,
      '2027-04-01',
    ]);
    expect(sut.returnedForecastConverted('d-1')).toBe(false);
  });
});

describe('undoing the conversion of a returned invoice', () => {
  const decidedOn = context({
    invoicesWithDecidedReturns: new Set(['inv-10347']),
  });

  it('is refused while its return is decided, before asking the reason', () => {
    const sut = putBack();

    expect(() =>
      sut.undoConversion('inv-10347', 5, null, '10347', decidedOn),
    ).toThrow(InvoiceReturnDecided);

    expect(sut.version()).toBe(5);
    expect(sut.isConverted('inv-10347')).toBe(true);
  });

  it('is refused loudly when nobody read whether a return is decided', () => {
    const sut = putBack();

    expect(() =>
      sut.undoConversion(
        'inv-10347',
        5,
        'اشتباه ثبت شد',
        '10347',
        context({ invoicesWithDecidedReturns: null }),
      ),
    ).toThrow('were not read');
  });

  it('is refused for its settled obligations first', () => {
    const sut = putBack();
    const firm = sut.obligations().find((each) => each.isFromConversion())!;

    expect(() =>
      sut.undoConversion('inv-10347', 5, null, '10347', {
        ...decidedOn,
        settled: SettledObligations.underLock([
          {
            id: 's-1',
            kind: 'return',
            accountDetailCode: '02/1/002',
            source: { document: 'proforma', reference: 'ref-1' },
            obligationId: firm.id.asString(),
            amount: 7_000_000n,
            receiptReference: null,
            awaitedBounces: [],
            returnDecisionId: null,
            at: NOW,
          },
        ]),
      }),
    ).toThrow(ObligationSettled);
  });

  it('is allowed for another invoice', () => {
    const sut = putBack();
    convert(sut, invoice('10412', 20_000_000n));

    sut.undoConversion('inv-10412', 6, 'دلیل', '10412', decidedOn);

    expect(sut.isConverted('inv-10412')).toBe(false);
  });
});

describe('a returned forecast beside the agreement’s own obligations', () => {
  it('leaves a missing obligation its whole room when it is filled in', () => {
    const sut = putBack();
    sut.saveDeliveries(5, deliveryOne(null), 'دلیل', context());
    expect(forecasts(sut)).toEqual([RETURNED]);

    sut.saveDeliveries(6, deliveryOne(), 'دلیل', context());

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('never counts what a conversion took of it against its term', () => {
    const sut = putBack();
    convert(
      sut,
      invoice('10412', 20_000_000n),
      context(),
      fromTheReturned(sut, 14_000_000n),
    );

    sut.saveDeliveries(6, deliveryOne(null), 'دلیل', context());
    sut.saveDeliveries(7, deliveryOne(), 'دلیل', context());

    expect(forecasts(sut)).toEqual([
      INSTALMENT_1,
      INSTALMENT_2,
      ['پیش‌بینی مرجوعی 7811', 6_000_000n, RETURNED_ON],
    ]);
  });

  it('keeps its date when a delivery moves', () => {
    const sut = putBack();
    const own = sut.obligations().at(-1)!;

    sut.saveDeliveries(5, deliveryOne('2027-01-05'), 'دلیل', context());

    expect(forecasts(sut)).toEqual([
      ['قسط 1', 28_000_000n, '2027-02-04'],
      ['قسط 2', 28_000_000n, '2027-03-06'],
      RETURNED,
    ]);
    expect(own.isActive()).toBe(true);
  });

  it('keeps its own date when an undo brings it back after a delivery moved', () => {
    const sut = putBack();
    convert(sut, invoice('10500', 100_000_000n));
    sut.saveDeliveries(6, deliveryOne('2027-01-05'), 'دلیل', context());

    sut.undoConversion('inv-10500', 7, 'دلیل', '10500', context());

    expect(forecasts(sut).at(-1)).toEqual(RETURNED);
  });
});

describe('closing and reopening', () => {
  it('takes it out and brings it back at its amount and date', () => {
    const sut = putBack();

    sut.close('approved', 'دلیل', context(), NOTHING_FREED);
    expect(forecasts(sut)).toEqual([]);

    sut.reopen('closed', 'دلیل', context(), false);
    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('brings back what a conversion had left of it', () => {
    const sut = putBack();
    convert(sut, invoice('10500', 90_000_000n));
    sut.close('approved', 'دلیل', context(), NOTHING_FREED);

    sut.reopen('closed', 'دلیل', context(), false);

    expect(forecasts(sut)).toEqual([
      ['پیش‌بینی مرجوعی 7811', 10_000_000n, RETURNED_ON],
    ]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('brings it back though the terms no longer fit the final amount', () => {
    const sut = putBack();
    sut.close('approved', 'دلیل', context(), NOTHING_FREED);

    sut.reopen('closed', 'دلیل', at(50_000_000n), false);

    expect(forecasts(sut)).toEqual([RETURNED]);
  });

  it('does not bring it back once its decision was undone meanwhile', () => {
    const sut = putBack();
    sut.close('approved', 'دلیل', context(), NOTHING_FREED);

    sut.takeBackFromForecast(6, 'd-1', 'اشتباه', context());
    sut.reopen('closed', 'دلیل', context(), false);

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2]);
    expect(sut.returnedTotal()).toBe(0n);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });
});

describe('taking a returned forecast back', () => {
  it('takes it out of the totals, kept, with one history entry and no event', () => {
    const sut = putBack();

    sut.takeBackFromForecast(5, 'd-1', 'اشتباه', context());

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2]);
    expect(sut.obligations().at(-1)).toMatchObject({
      outReason: 'return-undone',
      outVersion: 6,
    });
    expect(sut.returnedTotal()).toBe(0n);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
    expect(sut.moves().at(-1)).toMatchObject({
      move: 'undo-return',
      reason: 'اشتباه',
      returnDecisionId: 'd-1',
    });
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('is refused at another version, and while the forecast is converted, changing nothing', () => {
    const sut = putBack();
    convert(sut, invoice('10500', 90_000_000n));

    expect(() =>
      sut.takeBackFromForecast(5, 'd-1', 'اشتباه', context()),
    ).toThrow(ProformaChanged);
    expect(() =>
      sut.takeBackFromForecast(6, 'd-1', 'اشتباه', context()),
    ).toThrow(ReturnedForecastConverted);
    expect(sut.version()).toBe(6);
    expect(sut.returnedTotal()).toBe(20_000_000n);
  });

  it('refuses a decision that put nothing back, or was taken back already, as a bug', () => {
    const sut = putBack();
    sut.takeBackFromForecast(5, 'd-1', 'اشتباه', context());

    expect(() =>
      sut.takeBackFromForecast(6, 'd-1', 'اشتباه', context()),
    ).toThrow(/d-1/);
    expect(() =>
      sut.takeBackFromForecast(6, 'd-2', 'اشتباه', context()),
    ).toThrow(/d-2/);
  });
});

describe('a stored record with a returned forecast', () => {
  it('is accepted beside the same term’s own forecast', () => {
    const sut = ProformaStatus.fromPersistence(state(putBack()));

    expect(forecasts(sut)).toEqual([INSTALMENT_1, INSTALMENT_2, RETURNED]);
    expect(sut.returnedTotal()).toBe(20_000_000n);
  });

  it('is refused with two active forecasts of one decision', () => {
    const stored = state(putBack());
    const twice = stored.obligations.at(-1)!;

    expect(() =>
      ProformaStatus.fromPersistence({
        ...stored,
        obligations: [
          ...stored.obligations,
          twice.replacedBy(1n, twice.dueDate),
        ],
      }),
    ).toThrow(/two active/);
  });
});
