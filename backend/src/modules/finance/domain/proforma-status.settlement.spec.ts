import { ProformaDeliveriesChanged } from './events/proforma-deliveries-changed.event';
import { ProformaDeliveriesRegistered } from './events/proforma-deliveries-registered.event';
import { ProformaTermsRegistered } from './events/proforma-terms-registered.event';
import { DeliveryInUse } from './exceptions/delivery-in-use.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { SettlementNotEditable } from './exceptions/settlement-not-editable.exception';
import { SettlementTermsExceedFinalAmount } from './exceptions/settlement-terms-exceed-final-amount.exception';
import {
  ProformaStatus,
  ProformaStatusState,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { Delivery, DeliverySchedule } from './value/delivery-schedule';
import { Obligation } from './value/obligation';
import { NOTHING_FREED } from './value/proforma-ending';
import { ProformaSummary } from './value/proforma-summary';
import { SettledObligations } from './value/settled-obligations';
import { SettlementTerm, TermAmount, TermDue } from './value/settlement-term';
import { SettlementTerms } from './value/settlement-terms';

// The Gherkin's pro-forma 1405090801 (الکتریک پارس), dated 1405/09/08, valid
// to 1405/09/20; "today" 1405/09/16 at 10:00 in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const LATER = new Date('2026-12-07T08:00:00.000Z');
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
    finalAmount: 165_920_000n,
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

function term(
  prepayment: boolean,
  amount: TermAmount,
  due: TermDue,
  methods: ('cash' | 'cheque')[] = [prepayment ? 'cash' : 'cheque'],
): SettlementTerm {
  return SettlementTerm.of({ prepayment, amount, methods, due });
}

/** 30% prepayment 3 days after approval; the rest 30 days after the invoice of delivery 1. */
function thirtyPercentAndRest(): SettlementTerms {
  return SettlementTerms.of([
    term(
      true,
      { kind: 'percentage', percent: 30 },
      { basis: 'after-approval', days: 3 },
    ),
    term(
      false,
      { kind: 'remainder' },
      { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
    ),
  ]);
}

function prepaymentOf(percent: number): SettlementTerms {
  return SettlementTerms.of([
    term(
      true,
      { kind: 'percentage', percent },
      { basis: 'after-approval', days: 3 },
    ),
    term(
      false,
      { kind: 'remainder' },
      { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
    ),
  ]);
}

function schedule(...deliveries: Delivery[]): DeliverySchedule {
  return DeliverySchedule.of(deliveries);
}

function deliveryOne(day: string | null = DELIVERY_1): DeliverySchedule {
  return schedule({
    number: 1,
    date: day === null ? null : date(day),
    note: 'مرحله اول',
  });
}

/** An awaiting pro-forma with delivery 1 and the 30%/rest terms, events released. */
function withTerms(
  deliveries = deliveryOne(),
  terms = thirtyPercentAndRest(),
): ProformaStatus {
  const sut = ProformaStatus.untouched('ref-1');
  sut.saveDeliveries(0, deliveries, null, context());
  sut.saveTerms(1, terms, null, context());
  sut.releaseEvents();
  return sut;
}

function approved(sut = withTerms()): ProformaStatus {
  sut.approve('awaiting', date(APPROVED_ON), context());
  sut.releaseEvents();
  return sut;
}

/** What the page shows of each obligation: kind, amount, due date, state. */
function summary(obligations: readonly Obligation[]) {
  return obligations.map((each) => ({
    kind: each.kind,
    amount: each.amount,
    dueDate: each.dueDate.asString(),
    state: each.state,
    outReason: each.outReason,
  }));
}

function active(kind: 'firm' | 'forecast', amount: bigint, dueDate: string) {
  return { kind, amount, dueDate, state: 'active', outReason: null };
}

function out(
  kind: 'firm' | 'forecast',
  amount: bigint,
  dueDate: string,
  outReason: string,
) {
  return { kind, amount, dueDate, state: 'out', outReason };
}

const FIRM_49 = active('firm', 49_776_000n, '2026-12-06');
const FORECAST_116 = active('forecast', 116_144_000n, '2027-01-25');

describe('ProformaStatus — settlement terms, deliveries and obligations', () => {
  describe('saving terms', () => {
    it('keeps the terms of an untouched pro-forma, recording «ثبت شرایط تسویه» with no reason', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.saveDeliveries(0, deliveryOne(), null, context());

      sut.saveTerms(1, thirtyPercentAndRest(), 'ignored', context());

      expect(sut.settlementTerms()?.titles()).toEqual(['پیش‌پرداخت', 'قسط 1']);
      expect(sut.version()).toBe(2);
      expect(sut.moves().at(-1)).toEqual({
        move: 'register-terms',
        fromStatus: 'awaiting',
        toStatus: 'awaiting',
        by: { userId: 'user-1', name: 'فرهادی' },
        at: NOW,
        reason: null,
        approvalDate: null,
        invoiceReference: null,
      });
    });

    it('records «تغییر شرایط تسویه» once terms were saved before', () => {
      const sut = withTerms();

      sut.saveTerms(2, prepaymentOf(40), null, context());

      expect(sut.moves().at(-1)?.move).toBe('change-terms');
    });

    it('records the terms before and after, as the pro-forma stood, in one event', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.saveTerms(
        0,
        SettlementTerms.of([
          term(
            true,
            { kind: 'fixed', rials: 50_000_000n },
            { basis: 'date', date: date('2026-12-11') },
            ['cash'],
          ),
        ]),
        null,
        context(),
      );

      expect(sut.releaseEvents()).toStrictEqual([
        new ProformaTermsRegistered(
          'ref-1',
          '1405090801',
          'الکتریک پارس',
          'awaiting',
          null,
          null,
          [
            {
              title: 'پیش‌پرداخت',
              prepayment: true,
              amountKind: 'fixed',
              amount: '50000000',
              methods: ['cash'],
              dueBasis: 'date',
              dueDate: '2026-12-11',
              dueDays: null,
              deliveryNumber: null,
            },
          ],
        ),
      ]);
    });

    it('refuses a stale version before anything else, changing nothing', () => {
      const sut = withTerms();

      expect(() => sut.saveTerms(1, prepaymentOf(40), null, context())).toThrow(
        ProformaChanged,
      );
      expect(sut.version()).toBe(2);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it.each(['void', 'closed'] as const)(
      'refuses terms of a %s pro-forma, after the version',
      (status) => {
        const sut = approved();
        if (status === 'void')
          sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);
        else sut.close('approved', 'دلیل', context(), NOTHING_FREED);

        expect(() =>
          sut.saveTerms(4, prepaymentOf(40), 'توافق تازه', context()),
        ).toThrow(SettlementNotEditable);
        expect(() =>
          sut.saveTerms(3, prepaymentOf(40), 'توافق تازه', context()),
        ).toThrow(ProformaChanged);
      },
    );

    it.each([null, ' '.repeat(3)])(
      'refuses a change of an approved pro-forma’s terms without a reason (%p)',
      (reason) => {
        const sut = approved();

        expect(() =>
          sut.saveTerms(3, prepaymentOf(40), reason, context()),
        ).toThrow(ReasonRequired);
      },
    );

    it('checks the reason before the terms themselves', () => {
      const sut = approved();
      const tooMuch = SettlementTerms.of([
        term(
          true,
          { kind: 'fixed', rials: 200_000_000n },
          { basis: 'after-approval', days: 0 },
        ),
      ]);

      expect(() => sut.saveTerms(3, tooMuch, null, context())).toThrow(
        ReasonRequired,
      );
      expect(() => sut.saveTerms(3, tooMuch, 'دلیل', context())).toThrow(
        SettlementTermsExceedFinalAmount,
      );
    });
  });

  describe('saving deliveries', () => {
    it('records «ثبت برنامه تحویل» for a first schedule and «تغییر برنامه تحویل» after', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.saveDeliveries(0, deliveryOne(), null, context());
      sut.saveDeliveries(
        1,
        schedule(
          { number: 1, date: date(DELIVERY_1), note: 'مرحله اول' },
          { number: 2, date: null, note: 'مرحله دوم' },
        ),
        null,
        context(),
      );

      expect(sut.moves().map((move) => move.move)).toEqual([
        'register-deliveries',
        'change-deliveries',
      ]);
      expect(sut.deliveries().list()).toHaveLength(2);
      const events = sut.releaseEvents();
      expect(events[0]).toBeInstanceOf(ProformaDeliveriesRegistered);
      expect(events[1]).toStrictEqual(
        new ProformaDeliveriesChanged(
          'ref-1',
          '1405090801',
          'الکتریک پارس',
          'awaiting',
          null,
          [{ number: 1, date: DELIVERY_1, note: 'مرحله اول' }],
          [
            { number: 1, date: DELIVERY_1, note: 'مرحله اول' },
            { number: 2, date: null, note: 'مرحله دوم' },
          ],
        ),
      );
    });

    it('refuses to leave out a delivery the terms use', () => {
      const sut = withTerms();

      expect(() =>
        sut.saveDeliveries(2, DeliverySchedule.of([]), null, context()),
      ).toThrow(DeliveryInUse);
    });
  });

  describe('obligations', () => {
    it('are created on approval with complete terms: firm for the prepayment, forecast for the rest', () => {
      const sut = withTerms();

      sut.approve('awaiting', date(APPROVED_ON), context());

      expect(summary(sut.obligations())).toEqual([FIRM_49, FORECAST_116]);
      expect(sut.obligations().map((each) => each.termTitle)).toEqual([
        'پیش‌پرداخت',
        'قسط 1',
      ]);
      expect(sut.obligations()[1].methods).toEqual(['cheque']);
    });

    it('are not created on approval with incomplete terms, nor without terms', () => {
      const short = withTerms(
        deliveryOne(),
        SettlementTerms.of([
          term(
            true,
            { kind: 'fixed', rials: 100_000_000n },
            { basis: 'after-approval', days: 3 },
          ),
        ]),
      );
      const none = ProformaStatus.untouched('ref-1');

      short.approve('awaiting', date(APPROVED_ON), context());
      none.approve('awaiting', date(APPROVED_ON), context());

      expect(short.obligations()).toEqual([]);
      expect(none.obligations()).toEqual([]);
    });

    it('are created from the recorded approval date once a delivery date completes the terms', () => {
      const sut = approved(withTerms(deliveryOne(null)));

      sut.saveDeliveries(3, deliveryOne(), 'قطعی شد', context());

      expect(summary(sut.obligations())).toEqual([FIRM_49, FORECAST_116]);
    });

    it('go out when the terms change after approval, and a fresh set replaces them', () => {
      const sut = approved();

      sut.saveTerms(3, prepaymentOf(40), 'پیش‌پرداخت بیشتر', context());

      expect(summary(sut.obligations())).toEqual([
        out('firm', 49_776_000n, '2026-12-06', 'terms-changed'),
        out('forecast', 116_144_000n, '2027-01-25', 'terms-changed'),
        active('firm', 66_368_000n, '2026-12-06'),
        active('forecast', 99_552_000n, '2027-01-25'),
      ]);
      expect(sut.moves().at(-1)).toEqual(
        expect.objectContaining({
          move: 'change-terms',
          fromStatus: 'approved',
          toStatus: 'approved',
          reason: 'پیش‌پرداخت بیشتر',
        }),
      );
    });

    it('all go out when changed terms are incomplete, none replacing them', () => {
      const sut = approved();

      sut.saveTerms(
        3,
        SettlementTerms.of([
          term(
            true,
            { kind: 'fixed', rials: 10n },
            { basis: 'after-approval', days: 3 },
          ),
        ]),
        'دلیل',
        context(),
      );

      expect(sut.obligations().every((each) => each.state === 'out')).toBe(
        true,
      );
    });

    it('depending on a delivery whose date changed go out and come back re-dated, the others untouched', () => {
      const sut = approved();

      sut.saveDeliveries(3, deliveryOne('2027-01-05'), 'عقب افتاد', context());

      expect(summary(sut.obligations())).toEqual([
        FIRM_49,
        out('forecast', 116_144_000n, '2027-01-25', 'delivery-date-changed'),
        active('forecast', 116_144_000n, '2027-02-04'),
      ]);
    });

    it('depending on a delivery that lost its date go out and do not come back', () => {
      const sut = approved();

      sut.saveDeliveries(3, deliveryOne(null), 'نامشخص شد', context());

      expect(summary(sut.obligations())).toEqual([
        FIRM_49,
        out('forecast', 116_144_000n, '2027-01-25', 'delivery-date-changed'),
      ]);
    });

    it('stay as they are when a delivery is added or only a note changes', () => {
      const sut = approved();

      sut.saveDeliveries(
        3,
        schedule(
          { number: 1, date: date(DELIVERY_1), note: 'یادداشت تازه' },
          { number: 2, date: date('2027-01-21'), note: 'مرحله دوم' },
        ),
        'مرحله دوم',
        context(),
      );

      expect(summary(sut.obligations())).toEqual([FIRM_49, FORECAST_116]);
    });

    it('refuses a schedule change of an approved pro-forma without a reason', () => {
      const sut = approved();

      expect(() =>
        sut.saveDeliveries(3, deliveryOne('2027-01-05'), ' ', context()),
      ).toThrow(ReasonRequired);
    });

    it.each([
      ['step back', 'stepped-back'],
      ['void', 'voided'],
    ] as const)('all go out on a %s', (move, reason) => {
      const sut = approved();

      if (move === 'step back') sut.stepBack('approved', 'دلیل', context());
      else sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);

      expect(summary(sut.obligations())).toEqual([
        out('firm', 49_776_000n, '2026-12-06', reason),
        out('forecast', 116_144_000n, '2027-01-25', reason),
      ]);
    });

    it('keep the firm obligation active on a close, the forecasts going out', () => {
      const sut = approved();

      sut.close('approved', 'سفارش کامل تحویل شد', context(), NOTHING_FREED);

      expect(summary(sut.obligations())).toEqual([
        FIRM_49,
        out('forecast', 116_144_000n, '2027-01-25', 'closed'),
      ]);
    });

    it('come back fresh on approving again after a step back, dated from the new approval', () => {
      const sut = approved();
      sut.stepBack('approved', 'دلیل', context());

      sut.approve('awaiting', date('2026-12-05'), context());

      expect(summary(sut.obligations())).toEqual([
        out('firm', 49_776_000n, '2026-12-06', 'stepped-back'),
        out('forecast', 116_144_000n, '2027-01-25', 'stepped-back'),
        active('firm', 49_776_000n, '2026-12-08'),
        FORECAST_116,
      ]);
    });

    it.each([
      ['void', 2],
      ['closed', 1],
    ] as const)(
      'come back on reopening a %s pro-forma, from the kept approval date, minus what stayed active',
      (status, outCount) => {
        const sut = approved();
        if (status === 'void')
          sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);
        else sut.close('approved', 'دلیل', context(), NOTHING_FREED);

        sut.reopen(status, 'اشتباه ثبت شده بود', context(), false);

        const obligations = sut.obligations();
        expect(
          summary(obligations.filter((each) => each.state === 'active')),
        ).toEqual(expect.arrayContaining([FIRM_49, FORECAST_116]));
        expect(
          obligations.filter((each) => each.state === 'active'),
        ).toHaveLength(2);
        expect(obligations.filter((each) => each.state === 'out')).toHaveLength(
          outCount,
        );
      },
    );

    it('stay out on reopening a pro-forma voided while awaiting', () => {
      const sut = withTerms();
      sut.voidProforma('awaiting', 'دلیل', context(), NOTHING_FREED);

      sut.reopen('void', 'دلیل', context(), false);

      expect(sut.obligations()).toEqual([]);
    });

    it('record when, and by which write, they went out', () => {
      const sut = approved();

      sut.stepBack('approved', 'دلیل', context({ at: LATER }));

      expect(sut.obligations().map((each) => each.outAt)).toEqual([
        LATER,
        LATER,
      ]);
      expect(sut.obligations().map((each) => each.outVersion)).toEqual([4, 4]);
    });
  });

  describe('settlement flags', () => {
    it('flags nothing while awaiting without terms', () => {
      expect(
        ProformaStatus.untouched('ref-1').settlementFlags(165_920_000n),
      ).toEqual([]);
    });

    it('flags an approved pro-forma without terms as incomplete', () => {
      const sut = approved(ProformaStatus.untouched('ref-1'));

      expect(sut.settlementFlags(165_920_000n)).toEqual(['incomplete-terms']);
    });

    it.each([
      [165_920_000n, []],
      [170_000_000n, ['obligations-mismatch']],
    ])(
      'with percentage terms and a final amount now of %p flags %p',
      (finalAmount, flags) => {
        expect(approved().settlementFlags(finalAmount)).toEqual(flags);
      },
    );

    it.each([
      [50_000_000n, 115_920_000n, 170_000_000n, ['incomplete-terms']],
      [50_000_000n, 115_920_000n, 160_000_000n, ['incomplete-terms']],
      [50_000_000n, 50_000_000n, 100_000_000n, ['obligations-mismatch']],
    ])(
      'with fixed terms of %p and %p and a final amount now of %p flags %p',
      (first, second, finalAmount, flags) => {
        const sut = approved(
          withTerms(
            deliveryOne(),
            SettlementTerms.of([
              term(
                true,
                { kind: 'fixed', rials: first },
                { basis: 'after-approval', days: 3 },
              ),
              term(
                false,
                { kind: 'fixed', rials: second },
                { basis: 'date', date: date('2027-03-06') },
              ),
            ]),
          ),
        );

        expect(sut.settlementFlags(finalAmount)).toEqual(flags);
      },
    );
  });

  describe('the deliveries entry in the history', () => {
    it('reads «تغییر» once a schedule was saved, even after it was emptied', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.saveDeliveries(0, deliveryOne(), null, context());
      sut.saveDeliveries(1, DeliverySchedule.none(), null, context());
      sut.releaseEvents();

      sut.saveDeliveries(2, deliveryOne(), null, context());

      expect(sut.moves().at(-1)?.move).toBe('change-deliveries');
      expect(sut.releaseEvents()[0]).toBeInstanceOf(ProformaDeliveriesChanged);
    });

    it('reads «ثبت» for a first save, even of an empty schedule', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.saveDeliveries(0, DeliverySchedule.none(), null, context());

      expect(sut.moves().at(-1)?.move).toBe('register-deliveries');
    });
  });

  describe('obligations as entities', () => {
    it('keep their identity from write to write', () => {
      const sut = approved();
      const ids = sut.obligations().map((each) => each.id.asString());

      sut.close('approved', 'دلیل', context(), NOTHING_FREED);

      expect(sut.obligations().map((each) => each.id.asString())).toEqual(ids);
      expect(new Set(ids).size).toBe(2);
    });

    it('re-dated, are a new obligation beside the one that went out', () => {
      const sut = approved();

      sut.saveDeliveries(3, deliveryOne('2027-01-05'), 'عقب افتاد', context());

      const [, wentOut, redated] = sut.obligations();
      expect(redated.id.equals(wentOut.id)).toBe(false);
    });

    it('keep the title they were derived with after the terms change', () => {
      const sut = approved();

      sut.saveTerms(
        3,
        SettlementTerms.of([
          term(
            false,
            { kind: 'percentage', percent: 50 },
            { basis: 'date', date: date('2027-01-01') },
          ),
          term(
            false,
            { kind: 'remainder' },
            { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
          ),
        ]),
        'بدون پیش‌پرداخت',
        context(),
      );

      expect(sut.obligations().map((each) => each.termTitle)).toEqual([
        'پیش‌پرداخت',
        'قسط 1',
        'قسط 1',
        'قسط 2',
      ]);
    });

    it('tell a save which are new and which went out since the record was loaded', () => {
      const sut = ProformaStatus.fromPersistence(stateOf(approved()));
      const [firm, forecast] = sut.obligations();

      sut.saveDeliveries(3, deliveryOne('2027-01-05'), 'عقب افتاد', context());

      expect(sut.obligationsTakenOutSinceLoad()).toEqual([forecast]);
      expect(summary(sut.obligationsSinceLoad())).toEqual([
        active('forecast', 116_144_000n, '2027-02-04'),
      ]);
      expect(sut.obligations()[0]).toBe(firm);
    });
  });

  describe('a stored record whose obligations the writes could not have left', () => {
    it('is refused with two active obligations for one term', () => {
      expect(
        loading({ obligations: [storedObligation(1), storedObligation(1)] }),
      ).toThrow(/term/);
    });

    it.each(['awaiting', 'void'] as const)(
      'is refused with an active obligation while %s',
      (status) => {
        expect(
          loading({
            status,
            approvalDate: null,
            statusBeforeClosing: status === 'void' ? 'awaiting' : null,
            obligations: [storedObligation(0, 'firm')],
          }),
        ).toThrow(/active/);
      },
    );

    it('is refused closed with an active forecast, and accepted with an active firm one', () => {
      const closed = {
        status: 'closed',
        statusBeforeClosing: 'approved',
      } as const;

      expect(
        loading({ ...closed, obligations: [storedObligation(1, 'forecast')] }),
      ).toThrow(/forecast/);
      expect(
        loading({ ...closed, obligations: [storedObligation(0, 'firm')] }),
      ).not.toThrow();
    });

    it('is refused with an active obligation and no terms', () => {
      expect(
        loading({ terms: null, obligations: [storedObligation(0, 'firm')] }),
      ).toThrow(/terms/);
    });

    it.each(['void', 'closed'] as const)(
      'is refused %s from approved without an approval date',
      (status) => {
        expect(
          loading({
            status,
            statusBeforeClosing: 'approved',
            approvalDate: null,
            obligations: [],
          }),
        ).toThrow(/approval date/);
      },
    );
  });

  describe('a final amount that fell since approval', () => {
    it('derives the forecast on reopening capped at what the firm one kept leaves of the amount now', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.saveDeliveries(0, deliveryOne(), null, at(1000n));
      sut.saveTerms(1, prepaymentOf(50), null, at(1000n));
      sut.approve('awaiting', date(APPROVED_ON), at(1000n));
      sut.close('approved', 'دلیل', at(800n), NOTHING_FREED);

      sut.reopen('closed', 'دلیل', at(800n), false);

      expect(
        summary(sut.obligations().filter((each) => each.state === 'active')),
      ).toEqual([
        active('firm', 500n, '2026-12-06'),
        active('forecast', 300n, '2027-01-25'),
      ]);
      expect(sut.activeObligationsTotal()).toBe(800n);
      expect(sut.settlementFlags(800n)).toEqual([]);
    });

    it('caps the forecast at 110,224,000 reopening the Gherkin’s pro-forma at 160,000,000', () => {
      const sut = approved();
      sut.close('approved', 'دلیل', at(160_000_000n), NOTHING_FREED);

      sut.reopen('closed', 'دلیل', at(160_000_000n), false);

      expect(
        summary(sut.obligations().filter((each) => each.state === 'active')),
      ).toEqual([FIRM_49, active('forecast', 110_224_000n, '2027-01-25')]);
    });

    it('caps the forecast the same way when its delivery is dated again', () => {
      const sut = approved();
      sut.saveDeliveries(3, deliveryOne(null), 'نامشخص شد', context());

      sut.saveDeliveries(4, deliveryOne(), 'قطعی شد', at(160_000_000n));

      expect(
        summary(sut.obligations().filter((each) => each.state === 'active')),
      ).toEqual([FIRM_49, active('forecast', 110_224_000n, '2027-01-25')]);
    });

    it('derives nothing for a term the kept obligations leave no room for', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.saveDeliveries(0, deliveryOne(), null, at(1000n));
      sut.saveTerms(1, prepaymentOf(50), null, at(1000n));
      sut.approve('awaiting', date(APPROVED_ON), at(1000n));
      sut.close('approved', 'دلیل', at(400n), NOTHING_FREED);

      sut.reopen('closed', 'دلیل', at(400n), false);

      expect(
        summary(sut.obligations().filter((each) => each.state === 'active')),
      ).toEqual([active('firm', 500n, '2026-12-06')]);
    });
  });
});

/** Loading the stored record `approved()` leaves, with `overrides`, deferred. */
function loading(overrides: Partial<ProformaStatusState>) {
  return () =>
    ProformaStatus.fromPersistence({ ...stateOf(approved()), ...overrides });
}

function storedObligation(
  termPosition: number,
  kind: 'firm' | 'forecast' = 'forecast',
): Obligation {
  return Obligation.derived({
    termPosition,
    termTitle: 'قسط 1',
    kind,
    amount: 1000n,
    dueDate: date('2027-01-25'),
    methods: ['cheque'],
  });
}

/** A write's context against the pro-forma with `finalAmount` now. */
function at(finalAmount: bigint): ProformaWriteContext {
  return context({ proforma: proforma({ finalAmount }) });
}

/** The record as a store would hold it. */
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
