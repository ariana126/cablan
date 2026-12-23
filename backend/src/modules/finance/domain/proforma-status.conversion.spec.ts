import { ConversionUndone } from './events/conversion-undone.event';
import { InvoiceConverted } from './events/invoice-converted.event';
import { InvoiceAlreadyConverted } from './exceptions/invoice-already-converted.exception';
import { InvoiceAmountChanged } from './exceptions/invoice-amount-changed.exception';
import { InvoiceAmountZero } from './exceptions/invoice-amount-zero.exception';
import { InvoiceConversionNotFound } from './exceptions/invoice-conversion-not-found.exception';
import { ObligationsMismatch } from './exceptions/obligations-mismatch.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaHasConvertedInvoices } from './exceptions/proforma-has-converted-invoices.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { SettlementNotEditable } from './exceptions/settlement-not-editable.exception';
import { SettlementTermsIncomplete } from './exceptions/settlement-terms-incomplete.exception';
import { SettlementTermsLockedByConversion } from './exceptions/settlement-terms-locked-by-conversion.exception';
import {
  ProformaStatus,
  ProformaStatusState,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { ConversionRequest } from './value/conversion-proposal';
import { DeliverySchedule } from './value/delivery-schedule';
import { LinkedInvoice } from './value/linked-invoice';
import { Obligation } from './value/obligation';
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
const LATER = new Date('2026-12-31T08:00:00.000Z');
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

/** Converts `linked` as proposed. */
function convert(
  sut: ProformaStatus,
  linked: LinkedInvoice,
  ctx = context(),
): void {
  sut.convertInvoice(
    sut.version(),
    linked,
    linked.amountForProforma,
    asProposed(sut, linked, ctx.proforma.finalAmount),
    null,
    ctx,
  );
}

/** What the page shows of an obligation: kind, amount, due date, state, invoice. */
function rows(sut: ProformaStatus, state: 'active' | 'out' = 'active') {
  const invoiceOf = (obligation: Obligation) =>
    sut
      .conversions()
      .find((each) => each.id.asString() === obligation.conversionId)
      ?.invoiceReference ?? null;
  return sut
    .obligationsInReadingOrder()
    .filter((each) => each.state === state)
    .map((each) => [
      each.kind,
      each.amount,
      each.dueDate.asString(),
      invoiceOf(each),
      ...(state === 'out' ? [each.outReason] : []),
    ]);
}

const PREPAYMENT = ['firm', 30_000_000n, '2026-12-06', null];

describe('converting an invoice', () => {
  it('makes firm obligations by the proposal and shrinks the forecasts by as much (the BRD example)', () => {
    const sut = approved();

    convert(sut, INVOICE_10347);

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['firm', 7_000_000n, '2027-01-22', 'inv-10347'],
      ['firm', 7_000_000n, '2027-02-21', 'inv-10347'],
      ['forecast', 28_000_000n, '2027-01-25', null],
      ['forecast', 28_000_000n, '2027-02-24', null],
    ]);
    expect(rows(sut, 'out')).toEqual([
      ['forecast', 35_000_000n, '2027-01-25', null, 'converted'],
      ['forecast', 35_000_000n, '2027-02-24', null, 'converted'],
    ]);
  });

  it('records the conversion with its amount, share, surplus and shrinks', () => {
    const sut = approved();

    convert(sut, INVOICE_10347);

    const [conversion] = sut.activeConversions();
    expect(conversion.invoiceReference).toBe('inv-10347');
    expect(conversion.invoiceAmount).toBe(20_000_000n);
    expect(conversion.prepaymentShare).toBe(6_000_000n);
    expect(conversion.surplus).toBe(0n);
    expect(conversion.shrinks.map((shrink) => shrink.shrink)).toEqual([
      7_000_000n,
      7_000_000n,
    ]);
    expect(conversion.by).toEqual({ userId: 'user-1', name: 'فرهادی' });
  });

  it('appends one history entry and records one event with what it made', () => {
    const sut = approved();

    convert(sut, INVOICE_10347);

    expect(sut.version()).toBe(4);
    expect(sut.moves().at(-1)).toMatchObject({
      move: 'convert-invoice',
      fromStatus: 'approved',
      toStatus: 'approved',
      reason: null,
      approvalDate: null,
      invoiceReference: 'inv-10347',
    });
    const events = sut.releaseEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(InvoiceConverted);
    expect(events[0]).toMatchObject({
      reference: 'ref-1',
      number: '1405090801',
      customerName: 'الکتریک پارس',
      invoiceReference: 'inv-10347',
      invoiceNumber: '10347',
      invoiceAmount: '20000000',
      prepaymentShare: '6000000',
      surplus: '0',
      reason: null,
      firm: [
        { title: 'قسط 1', amount: '7000000', dueDate: '2027-01-22' },
        { title: 'قسط 2', amount: '7000000', dueDate: '2027-02-21' },
      ],
      shrinks: [
        {
          title: 'قسط 1',
          from: '35000000',
          to: '28000000',
          remainderDueDate: '2027-01-25',
        },
        {
          title: 'قسط 2',
          from: '35000000',
          to: '28000000',
          remainderDueDate: '2027-02-24',
        },
      ],
    });
  });

  it('takes the second invoice’s share from what the first left of the prepayment', () => {
    const sut = approved();
    convert(sut, INVOICE_10347);

    const proposal = sut.proposeConversion(
      invoice('10412', 48_000_000n, '2026-12-29'),
      proforma(),
    );

    expect(proposal.prepaymentShare).toBe(14_400_000n);
    expect(proposal.prepaymentShareLeft).toBe(24_000_000n);
  });

  it('spreads a later invoice over the installments once the share is used up, no mismatch raised', () => {
    const sut = approved();
    convert(sut, invoice('10301', 100_000_000n, '2026-12-22'));

    convert(sut, INVOICE_10347);

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['firm', 35_000_000n, '2027-01-21', 'inv-10301'],
      ['firm', 35_000_000n, '2027-02-20', 'inv-10301'],
      ['firm', 10_000_000n, '2027-01-22', 'inv-10347'],
      ['firm', 10_000_000n, '2027-02-21', 'inv-10347'],
    ]);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('makes a surplus firm too, without raising the obligations mismatch', () => {
    const sut = approved();

    convert(sut, invoice('10600', 120_000_000n, '2026-12-26'));

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['firm', 45_000_000n, '2027-01-25', 'inv-10600'],
      ['firm', 45_000_000n, '2027-02-24', 'inv-10600'],
    ]);
    expect(sut.activeConversions()[0].surplus).toBe(20_000_000n);
    expect(sut.settlementFlags(100_000_000n)).toEqual([]);
  });

  it('keeps a forecast it does not shrink, and moves a remainder’s date when asked, with a reason', () => {
    const sut = approved();
    const request = asProposed(sut, INVOICE_10347);

    sut.convertInvoice(
      3,
      INVOICE_10347,
      20_000_000n,
      {
        firm: request.firm,
        shrinks: [
          {
            obligationId: request.shrinks[1].obligationId,
            shrink: 14_000_000n,
            remainderDueDate: date('2027-03-11'),
          },
        ],
      },
      '  کالای این فاکتور مربوط به مرحله دوم است ',
      context(),
    );

    expect(rows(sut).slice(3)).toEqual([
      ['forecast', 35_000_000n, '2027-01-25', null],
      ['forecast', 21_000_000n, '2027-03-11', null],
    ]);
    expect(sut.moves().at(-1)?.reason).toBe(
      'کالای این فاکتور مربوط به مرحله دوم است',
    );
  });

  describe('is refused, changing nothing,', () => {
    it('when the version is not the one the user saw, before the invoice amount', () => {
      const sut = approved();

      expect(attempt(sut, { version: 2, seen: 1n })).toThrow(ProformaChanged);
      expect(sut.version()).toBe(3);
    });

    it('when the invoice’s amount moved since the proposal, before the status', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(attempt(sut, { version: 0, seen: 25_000_000n })).toThrow(
        InvoiceAmountChanged,
      );
    });

    it('when the pro-forma is not approved', () => {
      expect(
        attempt(ProformaStatus.untouched('ref-1'), { version: 0 }),
      ).toThrow(ProformaNotApproved);
    });

    it('when it is closed', () => {
      const sut = approved();
      sut.close('approved', 'سفارش تحویل شد', context(), NOTHING_FREED);

      expect(attempt(sut)).toThrow(ProformaNotApproved);
    });

    it('when its terms are incomplete', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.approve('awaiting', date(APPROVED_ON), context());

      expect(attempt(sut)).toThrow(SettlementTermsIncomplete);
    });

    it('when its obligations do not add up to the final amount now', () => {
      const sut = approved();

      expect(attempt(sut, { ctx: at(110_000_000n) })).toThrow(
        ObligationsMismatch,
      );
    });

    it('when the invoice is converted already', () => {
      const sut = approved();
      convert(sut, INVOICE_10347);

      expect(attempt(sut)).toThrow(InvoiceAlreadyConverted);
    });

    it('when the invoice’s amount for the pro-forma is zero', () => {
      const sut = approved();

      expect(attempt(sut, { linked: invoice('10347', 0n), seen: 0n })).toThrow(
        InvoiceAmountZero,
      );
    });

    it('when it differs from the proposal without a reason, after the amounts', () => {
      const sut = approved();
      const changed = {
        firm: [
          { termPosition: 1, amount: 10_000_000n, dueDate: date('2027-01-30') },
          { termPosition: 2, amount: 4_000_000n, dueDate: date('2027-02-21') },
        ],
        shrinks: asProposed(sut, INVOICE_10347).shrinks,
      };

      expect(attempt(sut, { request: changed, reason: '  ' })).toThrow(
        ReasonRequired,
      );
      expect(sut.obligations()).toHaveLength(3);
      expect(sut.version()).toBe(3);
      expect(sut.activeConversions()).toEqual([]);
    });
  });

  it('keeps a reason given for a conversion as proposed', () => {
    const sut = approved();

    sut.convertInvoice(
      3,
      INVOICE_10347,
      20_000_000n,
      asProposed(sut, INVOICE_10347),
      'طبق پیشنهاد',
      context(),
    );

    expect(sut.activeConversions()[0].reason).toBe('طبق پیشنهاد');
  });
});

describe('the proposal', () => {
  it.each([
    [
      'not approved',
      () => ProformaStatus.untouched('ref-1'),
      ProformaNotApproved,
    ],
    [
      'converted already',
      () => {
        const sut = approved();
        convert(sut, INVOICE_10347);
        return sut;
      },
      InvoiceAlreadyConverted,
    ],
  ])('is refused when the pro-forma is %s', (_case, make, refusal) => {
    expect(() => make().proposeConversion(INVOICE_10347, proforma())).toThrow(
      refusal,
    );
  });
});

describe('undoing a conversion', () => {
  it('takes its firm obligations out and gives the forecasts back what it shrank', () => {
    const sut = converted();

    sut.undoConversion(
      'inv-10347',
      4,
      'مبلغ فاکتور در نوسا اصلاح می شود',
      '10347',
      context({ at: LATER }),
    );

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['forecast', 35_000_000n, '2027-01-25', null],
      ['forecast', 35_000_000n, '2027-02-24', null],
    ]);
    expect(rows(sut, 'out').slice(0, 4)).toEqual([
      ['firm', 7_000_000n, '2027-01-22', 'inv-10347', 'conversion-undone'],
      ['firm', 7_000_000n, '2027-02-21', 'inv-10347', 'conversion-undone'],
      ['forecast', 28_000_000n, '2027-01-25', null, 'conversion-undone'],
      ['forecast', 28_000_000n, '2027-02-24', null, 'conversion-undone'],
    ]);
  });

  it('keeps the conversion, marked undone with who, when and why, and the invoice convertible again', () => {
    const sut = converted();

    sut.undoConversion('inv-10347', 4, 'دلیل', '10347', context({ at: LATER }));

    expect(sut.activeConversions()).toEqual([]);
    const [conversion] = sut.conversions();
    expect(conversion.isActive()).toBe(false);
    expect(conversion.undo).toEqual({
      by: { userId: 'user-1', name: 'فرهادی' },
      at: LATER,
      reason: 'دلیل',
      version: 5,
    });
    expect(() =>
      sut.proposeConversion(INVOICE_10347, proforma()),
    ).not.toThrow();
  });

  it('appends one history entry and records one event', () => {
    const sut = converted();

    sut.undoConversion('inv-10347', 4, 'دلیل', '10347', context());

    expect(sut.moves().at(-1)).toMatchObject({
      move: 'undo-conversion',
      fromStatus: 'approved',
      toStatus: 'approved',
      reason: 'دلیل',
      invoiceReference: 'inv-10347',
    });
    const events = sut.releaseEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(ConversionUndone);
    expect(events[0]).toMatchObject({
      reference: 'ref-1',
      invoiceReference: 'inv-10347',
      invoiceNumber: '10347',
      reason: 'دلیل',
    });
  });

  it('brings back a forecast it had shrunk to zero with the date of the row it took out', () => {
    const sut = converted(invoice('10301', 100_000_000n, '2026-12-22'));

    sut.undoConversion('inv-10301', 4, 'دلیل', '10301', context());

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['forecast', 35_000_000n, '2027-01-25', null],
      ['forecast', 35_000_000n, '2027-02-24', null],
    ]);
  });

  it('brings nothing back for a term whose forecast went out for another reason; the term is derived again whole', () => {
    // 10347 leaves 28,000,000 + 28,000,000; delivery 1 then made «نامشخص»
    // takes both out with nothing to re-date them to.
    const sut = converted();
    sut.saveDeliveries(4, deliveryOne(null), 'تاریخ نامشخص شد', context());

    sut.undoConversion('inv-10347', 5, 'دلیل', '10347', context());
    expect(rows(sut)).toEqual([PREPAYMENT]);
    sut.saveDeliveries(
      6,
      deliveryOne('2027-01-05'),
      'تاریخ معلوم شد',
      context(),
    );

    // 1405/10/15 + 30 and + 60: 1405/11/15 and 1405/12/15.
    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['forecast', 35_000_000n, '2027-02-04', null],
      ['forecast', 35_000_000n, '2027-03-06', null],
    ]);
  });

  it('brings back a forecast shrunk to zero with the date the row it took out had, one an earlier conversion moved included', () => {
    const sut = approved();
    // 10200 (10,000,000) shrinks each forecast by 3,500,000, the user moving
    // the first remainder to 1405/11/21.
    const first = asProposed(sut, invoice('10200', 10_000_000n));
    sut.convertInvoice(
      3,
      invoice('10200', 10_000_000n),
      10_000_000n,
      {
        ...first,
        shrinks: first.shrinks.map((row, index) =>
          index === 0 ? { ...row, remainderDueDate: date('2027-02-10') } : row,
        ),
      },
      'مشتری خواست',
      context(),
    );
    // 10301 (90,000,000) shrinks both remainders, 31,500,000 each, to zero.
    convert(sut, invoice('10301', 90_000_000n));

    sut.undoConversion('inv-10301', 5, 'دلیل', '10301', context());

    expect(rows(sut).slice(-2)).toEqual([
      ['forecast', 31_500_000n, '2027-02-10', null],
      ['forecast', 31_500_000n, '2027-02-24', null],
    ]);
  });

  it('re-dates such a forecast when its delivery’s date changed since', () => {
    const sut = converted(invoice('10301', 100_000_000n, '2026-12-22'));
    sut.saveDeliveries(4, deliveryOne('2027-01-05'), 'عقب افتاد', context());

    sut.undoConversion('inv-10301', 5, 'دلیل', '10301', context());

    expect(rows(sut).slice(1)).toEqual([
      ['forecast', 35_000_000n, '2027-02-04', null],
      ['forecast', 35_000_000n, '2027-03-06', null],
    ]);
  });

  it.each([
    [
      'an invoice with no active conversion',
      'inv-10412',
      4,
      'دلیل',
      InvoiceConversionNotFound,
    ],
    ['another version', 'inv-10347', 3, 'دلیل', ProformaChanged],
    ['no reason', 'inv-10347', 4, ' ', ReasonRequired],
  ] as const)('is refused for %s', (_case, ref, version, reason, refusal) => {
    const sut = converted();

    expect(() =>
      sut.undoConversion(ref, version, reason, null, context()),
    ).toThrow(refusal);
    expect(sut.activeConversions()).toHaveLength(1);
  });

  it('is refused on a closed pro-forma, before the reason', () => {
    const sut = converted();
    sut.close('approved', 'سفارش تحویل شد', context(), NOTHING_FREED);

    expect(() =>
      sut.undoConversion('inv-10347', 5, '', null, context()),
    ).toThrow(ProformaNotApproved);
  });
});

describe('a pro-forma with a converted invoice', () => {
  it('offers only close', () => {
    const sut = converted();
    const settled = SettledObligations.none();
    const facts = {
      linked: [],
      settled,
      detailCode: '02/1/002',
      bouncedReceipts: new Set<string>(),
    };

    expect(
      sut.allowedMoves(
        settled,
        {
          void: sut.endingBy('void', facts),
          close: sut.endingBy('close', facts),
        },
        false,
      ),
    ).toEqual(['close']);
  });

  it.each(['void', 'step back'] as const)(
    'refuses to %s, after the move check',
    (move) => {
      const sut = converted();
      const act = () =>
        move === 'void'
          ? sut.voidProforma('approved', 'لغو', context(), NOTHING_FREED)
          : sut.stepBack('approved', 'اشتباه', context());

      expect(act).toThrow(ProformaHasConvertedInvoices);
      expect(() =>
        sut.voidProforma('awaiting', 'لغو', context(), NOTHING_FREED),
      ).toThrow(/status/i);
      expect(sut.status()).toBe('approved');
    },
  );

  it('still refuses a move its status does not allow as such', () => {
    expect(() =>
      converted().reopen('approved', 'دلیل', context(), false),
    ).toThrow(ProformaMoveNotAllowed);
  });

  it('refuses a change of its terms, after the editable check', () => {
    const sut = converted();

    expect(() => sut.saveTerms(4, BRD_TERMS, 'توافق تازه', context())).toThrow(
      SettlementTermsLockedByConversion,
    );
    sut.close('approved', 'دلیل', context(), NOTHING_FREED);
    expect(() => sut.saveTerms(5, BRD_TERMS, 'دلیل', context())).toThrow(
      SettlementNotEditable,
    );
  });

  it('keeps the shrunk forecasts when closed and reopened', () => {
    const sut = converted();
    sut.close('approved', 'سفارش تحویل شد', context(), NOTHING_FREED);
    expect(rows(sut)).toHaveLength(3);

    sut.reopen('closed', 'بقیه سفارش هم ارسال می شود', context(), false);

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['firm', 7_000_000n, '2027-01-22', 'inv-10347'],
      ['firm', 7_000_000n, '2027-02-21', 'inv-10347'],
      ['forecast', 28_000_000n, '2027-01-25', null],
      ['forecast', 28_000_000n, '2027-02-24', null],
    ]);
  });

  it('derives no forecast a conversion consumed when reopened', () => {
    const sut = approved();
    convert(sut, invoice('10301', 100_000_000n, '2026-12-22'));
    sut.close('approved', 'دلیل', context(), NOTHING_FREED);

    sut.reopen('closed', 'دلیل', context(), false);

    expect(rows(sut).map(([kind]) => kind)).toEqual(['firm', 'firm', 'firm']);
  });

  it('re-dates its forecasts at their shrunk amounts when the delivery moves, the invoice’s firm obligations staying', () => {
    const sut = converted();

    sut.saveDeliveries(4, deliveryOne('2027-01-05'), 'عقب افتاد', context());

    expect(rows(sut)).toEqual([
      PREPAYMENT,
      ['firm', 7_000_000n, '2027-01-22', 'inv-10347'],
      ['firm', 7_000_000n, '2027-02-21', 'inv-10347'],
      ['forecast', 28_000_000n, '2027-02-04', null],
      ['forecast', 28_000_000n, '2027-03-06', null],
    ]);
  });

  it('is loaded back as it was stored', () => {
    const sut = converted();

    const loaded = ProformaStatus.fromPersistence(stateOf(sut));

    expect(rows(loaded)).toEqual(rows(sut));
    expect(loaded.activeConversions()).toHaveLength(1);
    expect(loaded.conversionsSinceLoad()).toEqual([]);
  });
});

describe('what the page reads of conversions', () => {
  it('tells whether an invoice may be converted now', () => {
    const sut = approved();

    expect(sut.mayConvert(INVOICE_10347, proforma())).toBe(true);
    expect(sut.mayConvert(invoice('10347', 0n), proforma())).toBe(false);
    expect(
      ProformaStatus.untouched('ref-1').mayConvert(INVOICE_10347, proforma()),
    ).toBe(false);
    convert(sut, INVOICE_10347);
    expect(sut.mayConvert(INVOICE_10347, proforma())).toBe(false);
  });

  it('names the invoice a firm obligation came from and the one that shrank a forecast taken out', () => {
    const sut = approved();
    convert(sut, INVOICE_10347);

    const byInvoice = (state: 'active' | 'out') =>
      sut
        .obligationsInReadingOrder()
        .filter((each) => each.state === state)
        .map((each) => [sut.invoiceOf(each), sut.outInvoiceOf(each)]);
    expect(byInvoice('active')).toEqual([
      [null, null],
      ['inv-10347', null],
      ['inv-10347', null],
      [null, null],
      [null, null],
    ]);
    expect(byInvoice('out')).toEqual([
      [null, 'inv-10347'],
      [null, 'inv-10347'],
    ]);
  });
});

describe('the invoice flags', () => {
  it('flag an invoice linked to the pro-forma with no active conversion, whatever the status', () => {
    expect(
      ProformaStatus.untouched('ref-1').invoiceFlags([INVOICE_10347]),
    ).toEqual(['invoice-to-convert']);
  });

  it('flag nothing once it is converted as it stands', () => {
    const sut = approved();
    convert(sut, INVOICE_10347);

    expect(sut.invoiceFlags([INVOICE_10347])).toEqual([]);
  });

  it.each([
    ['now gives another amount', [invoice('10347', 25_000_000n)]],
    ['is no longer linked or held', []],
  ])(
    'flag a mismatch when the converted invoice %s',
    (_case, linked: LinkedInvoice[]) => {
      const sut = approved();
      convert(sut, INVOICE_10347);

      expect(sut.invoiceFlags(linked)).toEqual(['invoice-mismatch']);
    },
  );
});

function stateOf(sut: ProformaStatus): ProformaStatusState {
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

/** `approved()` with `linked` converted as proposed, events released. */
function converted(linked = INVOICE_10347): ProformaStatus {
  const sut = approved();
  convert(sut, linked);
  sut.releaseEvents();
  return sut;
}

/** A conversion of `sut` as a thunk, the proposal's rows unless overridden. */
function attempt(
  sut: ProformaStatus,
  overrides: {
    version?: number;
    linked?: LinkedInvoice;
    seen?: bigint;
    request?: ConversionRequest;
    reason?: string | null;
    ctx?: ProformaWriteContext;
  } = {},
) {
  return () =>
    sut.convertInvoice(
      overrides.version ?? sut.version(),
      overrides.linked ?? INVOICE_10347,
      overrides.seen ?? 20_000_000n,
      overrides.request ?? {
        firm: [
          {
            termPosition: 1,
            amount: 7_000_000n,
            dueDate: date('2027-01-22'),
          },
          {
            termPosition: 2,
            amount: 7_000_000n,
            dueDate: date('2027-02-21'),
          },
        ],
        shrinks: [],
      },
      overrides.reason ?? null,
      overrides.ctx ?? context(),
    );
}

describe('reopening a closed pro-forma without a conversion (area 2 unchanged)', () => {
  it('derives its forecasts again against the final amount now', () => {
    const terms = SettlementTerms.of([
      term(
        true,
        { kind: 'fixed', rials: 50_000_000n },
        { basis: 'after-approval', days: 3 },
      ),
      term(false, { kind: 'remainder' }, { basis: 'after-approval', days: 30 }),
    ]);
    const sut = ProformaStatus.untouched('ref-1');
    sut.saveTerms(0, terms, null, at(165_920_000n));
    sut.approve('awaiting', date(APPROVED_ON), at(165_920_000n));
    sut.close('approved', 'سفارش تحویل شد', at(165_920_000n), NOTHING_FREED);

    sut.reopen('closed', 'بقیه سفارش', at(170_000_000n), false);

    expect(
      sut
        .obligationsInReadingOrder()
        .filter((each) => each.isActive())
        .map((each) => [each.kind, each.amount, each.dueDate.asString()]),
    ).toEqual([
      ['firm', 50_000_000n, '2026-12-06'],
      ['forecast', 120_000_000n, '2027-01-02'],
    ]);
  });
});
