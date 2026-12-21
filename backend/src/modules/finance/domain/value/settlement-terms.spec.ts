import { SettlementDeliveryNotFound } from '../exceptions/settlement-delivery-not-found.exception';
import { SettlementDueDateBeforeProforma } from '../exceptions/settlement-due-date-before-proforma.exception';
import { SettlementPrepaymentDueBasis } from '../exceptions/settlement-prepayment-due-basis.exception';
import { SettlementRemainderZero } from '../exceptions/settlement-remainder-zero.exception';
import { SettlementTermsExceedFinalAmount } from '../exceptions/settlement-terms-exceed-final-amount.exception';
import { SettlementTermsMultipleRemainders } from '../exceptions/settlement-terms-multiple-remainders.exception';
import { CalendarDate } from './calendar-date.vo';
import { DeliverySchedule } from './delivery-schedule';
import { SettlementTerm, TermAmount, TermDue } from './settlement-term';
import { SettlementTerms } from './settlement-terms';

// The Gherkin's pro-forma 1405090801 (الکتریک پارس), dated 1405/09/08.
const PROFORMA_DATE = CalendarDate.fromString('2026-11-29');
const FINAL = 165_920_000n;
// 1405/09/12.
const APPROVED_ON = CalendarDate.fromString('2026-12-03');

function date(value: string): CalendarDate {
  return CalendarDate.fromString(value);
}

function percent(value: number): TermAmount {
  return { kind: 'percentage', percent: value };
}

function rials(value: bigint): TermAmount {
  return { kind: 'fixed', rials: value };
}

const REMAINDER: TermAmount = { kind: 'remainder' };

function afterApproval(days: number): TermDue {
  return { basis: 'after-approval', days };
}

function afterInvoice(days: number, deliveryNumber: number): TermDue {
  return { basis: 'after-invoice', days, deliveryNumber };
}

function afterDelivery(days: number, deliveryNumber: number): TermDue {
  return { basis: 'after-delivery', days, deliveryNumber };
}

function on(day: string): TermDue {
  return { basis: 'date', date: date(day) };
}

function prepayment(amount: TermAmount, due: TermDue = afterApproval(3)) {
  return SettlementTerm.of({
    prepayment: true,
    amount,
    methods: ['cash'],
    due,
  });
}

function installment(amount: TermAmount, due: TermDue = on('2027-03-06')) {
  return SettlementTerm.of({
    prepayment: false,
    amount,
    methods: ['cheque'],
    due,
  });
}

// Delivery 1 on 1405/10/05.
const ONE_DELIVERY = DeliverySchedule.of([
  { number: 1, date: date('2026-12-26'), note: 'مرحله اول' },
]);

/** What `act` throws; fails the spec when it throws nothing. */
function thrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  throw new Error('Expected a refusal, but nothing was thrown');
}

/** The terms' checks against the pro-forma and a schedule of one delivery. */
function accepting(terms: SettlementTerm[], finalAmount = FINAL) {
  return () =>
    SettlementTerms.of(terms).assertAcceptable(
      { date: PROFORMA_DATE, finalAmount },
      ONE_DELIVERY,
      'ref-1',
    );
}

describe('SettlementTerms', () => {
  describe('resolving against the final amount', () => {
    it('resolves a 30% prepayment rounded down and the remainder exactly', () => {
      const sut = SettlementTerms.of([
        prepayment(percent(30)),
        installment(REMAINDER, afterInvoice(30, 1)),
      ]);

      const resolved = sut.resolve(FINAL, null, ONE_DELIVERY);

      expect(resolved.terms.map((term) => term.resolvedAmount)).toEqual([
        49_776_000n,
        116_144_000n,
      ]);
      expect(resolved.total).toBe(FINAL);
      expect(resolved.complete).toBe(true);
    });

    it('gives the rounding difference to the last percentage when the percentages reach 100', () => {
      const sut = SettlementTerms.of([
        prepayment(percent(30)),
        installment(percent(70)),
      ]);

      const resolved = sut.resolve(165_920_001n, null, ONE_DELIVERY);

      expect(resolved.terms.map((term) => term.resolvedAmount)).toEqual([
        49_776_000n,
        116_144_001n,
      ]);
      expect(resolved.complete).toBe(true);
    });

    it('rounds every percentage down when they do not reach 100', () => {
      const sut = SettlementTerms.of([
        prepayment(percent(30)),
        installment(percent(60)),
      ]);

      const resolved = sut.resolve(165_920_001n, null, ONE_DELIVERY);

      expect(resolved.terms.map((term) => term.resolvedAmount)).toEqual([
        49_776_000n,
        99_552_000n,
      ]);
      expect(resolved.complete).toBe(false);
    });

    it('is incomplete when it adds up to less than the final amount', () => {
      const sut = SettlementTerms.of([prepayment(rials(100_000_000n))]);

      const resolved = sut.resolve(FINAL, null, ONE_DELIVERY);

      expect(resolved.total).toBe(100_000_000n);
      expect(resolved.finalAmount).toBe(FINAL);
      expect(resolved.complete).toBe(false);
    });

    it('is incomplete, showing the excess, once the final amount fell below the terms', () => {
      const sut = SettlementTerms.of([
        prepayment(rials(50_000_000n)),
        installment(rials(115_920_000n)),
      ]);

      const resolved = sut.resolve(160_000_000n, null, ONE_DELIVERY);

      expect(resolved.total).toBe(165_920_000n);
      expect(resolved.complete).toBe(false);
    });

    it('lets a remainder resolve to zero or less once the final amount fell, and is then incomplete', () => {
      const sut = SettlementTerms.of([
        prepayment(rials(100_000_000n)),
        installment(REMAINDER),
      ]);

      const resolved = sut.resolve(90_000_000n, null, ONE_DELIVERY);

      expect(resolved.terms[1].resolvedAmount).toBe(-10_000_000n);
      expect(resolved.complete).toBe(false);
    });

    it('is incomplete while a delivery-based term’s delivery has no date', () => {
      const sut = SettlementTerms.of([
        prepayment(percent(30)),
        installment(REMAINDER, afterInvoice(30, 1)),
      ]);
      const undated = DeliverySchedule.of([
        { number: 1, date: null, note: null },
      ]);

      const resolved = sut.resolve(FINAL, null, undated);

      expect(resolved.total).toBe(FINAL);
      expect(resolved.complete).toBe(false);
      expect(resolved.terms[1].dueOn).toBeNull();
    });

    it.each([
      ['10 days after approval', afterApproval(10), '2026-12-13'],
      ['a fixed date', on('2027-03-06'), '2027-03-06'],
      ['0 days after delivery 1', afterDelivery(0, 1), '2026-12-26'],
      ['15 days after delivery 1', afterDelivery(15, 1), '2027-01-10'],
      [
        '30 days after the invoice of delivery 1 (from its delivery date)',
        afterInvoice(30, 1),
        '2027-01-25',
      ],
    ])('dates a term due %s', (_basis, due, expected) => {
      const sut = SettlementTerms.of([
        prepayment(rials(50_000_000n)),
        installment(REMAINDER, due),
      ]);

      const resolved = sut.resolve(FINAL, APPROVED_ON, ONE_DELIVERY);

      expect(resolved.terms[1].dueOn).toEqual(date(expected));
    });

    it('leaves an after-approval term undated while the pro-forma has no approval date, still complete', () => {
      const sut = SettlementTerms.of([
        prepayment(percent(30)),
        installment(REMAINDER),
      ]);

      const resolved = sut.resolve(FINAL, null, ONE_DELIVERY);

      expect(resolved.terms[0].dueOn).toBeNull();
      expect(resolved.complete).toBe(true);
    });
  });

  describe('titles', () => {
    it('names one prepayment «پیش‌پرداخت» and numbers the installments in order', () => {
      const sut = SettlementTerms.of([
        installment(rials(1n)),
        prepayment(rials(1n)),
        installment(REMAINDER),
      ]);

      expect(sut.titles()).toEqual(['قسط 1', 'پیش‌پرداخت', 'قسط 2']);
    });

    it('numbers the prepayments only when there are several', () => {
      const sut = SettlementTerms.of([
        prepayment(rials(1n)),
        prepayment(rials(2n)),
        installment(REMAINDER),
      ]);

      expect(sut.titles()).toEqual(['پیش‌پرداخت 1', 'پیش‌پرداخت 2', 'قسط 1']);
    });
  });

  describe('refusals, in the contract’s order', () => {
    it('accepts complete terms', () => {
      expect(
        accepting([
          prepayment(percent(30)),
          installment(REMAINDER, afterInvoice(30, 1)),
        ]),
      ).not.toThrow();
    });

    it('accepts terms short of the final amount', () => {
      expect(accepting([prepayment(rials(100_000_000n))])).not.toThrow();
    });

    it('refuses terms adding up to more than the final amount', () => {
      expect(
        accepting([
          prepayment(rials(100_000_000n)),
          installment(rials(70_000_000n)),
        ]),
      ).toThrow(SettlementTermsExceedFinalAmount);
    });

    it('refuses a remainder that resolves to zero', () => {
      expect(
        accepting([prepayment(rials(FINAL)), installment(REMAINDER)]),
      ).toThrow(SettlementRemainderZero);
    });

    it('refuses a remainder beside percentages reaching 100%, whatever the rounding leaves over', () => {
      expect(
        accepting(
          [
            prepayment(percent(50)),
            installment(percent(50), on('2027-01-01')),
            installment(REMAINDER),
          ],
          165_920_001n,
        ),
      ).toThrow(SettlementRemainderZero);
    });

    it('refuses more than one remainder, before anything else', () => {
      expect(
        accepting([
          prepayment(REMAINDER, afterInvoice(3, 9)),
          installment(REMAINDER, on('2026-11-01')),
        ]),
      ).toThrow(SettlementTermsMultipleRemainders);
    });

    it.each([afterDelivery(10, 1), afterInvoice(3, 1)])(
      'refuses a prepayment due on a delivery or an invoice (%p)',
      (due) => {
        expect(
          accepting([prepayment(percent(30), due), installment(REMAINDER)]),
        ).toThrow(SettlementPrepaymentDueBasis);
      },
    );

    it('refuses a fixed due date before the pro-forma’s own date, but not on it', () => {
      expect(
        accepting([
          prepayment(rials(50_000_000n)),
          installment(REMAINDER, on('2026-11-22')),
        ]),
      ).toThrow(SettlementDueDateBeforeProforma);
      expect(
        accepting([
          prepayment(rials(50_000_000n)),
          installment(REMAINDER, on('2026-11-29')),
        ]),
      ).not.toThrow();
    });

    it('refuses a term naming a delivery not in the schedule, naming it', () => {
      const refusal = thrownBy(
        accepting([
          prepayment(percent(30)),
          installment(REMAINDER, afterDelivery(15, 2)),
        ]),
      );

      expect(refusal).toBeInstanceOf(SettlementDeliveryNotFound);
      expect(refusal).toMatchObject({ deliveryNumber: 2 });
    });

    it('checks the prepayment basis before the due date and the due date before the delivery', () => {
      expect(
        accepting([
          prepayment(percent(30), afterDelivery(1, 9)),
          installment(REMAINDER, on('2026-01-01')),
        ]),
      ).toThrow(SettlementPrepaymentDueBasis);
      expect(
        accepting([
          prepayment(percent(30)),
          installment(rials(1n), afterDelivery(1, 9)),
          installment(REMAINDER, on('2026-01-01')),
        ]),
      ).toThrow(SettlementDueDateBeforeProforma);
    });
  });

  it('names the terms that use a delivery', () => {
    const sut = SettlementTerms.of([
      prepayment(percent(30)),
      installment(rials(1n), afterDelivery(15, 2)),
      installment(REMAINDER, afterInvoice(30, 2)),
    ]);

    expect(sut.titlesUsing(2)).toEqual(['قسط 1', 'قسط 2']);
    expect(sut.titlesUsing(1)).toEqual([]);
  });

  it('refuses to exist without a term', () => {
    expect(() => SettlementTerms.of([])).toThrow('at least one term');
  });
});

describe('SettlementTerm', () => {
  it('lists its methods in the contract’s order, whatever order they came in', () => {
    const sut = SettlementTerm.of({
      prepayment: false,
      amount: REMAINDER,
      methods: ['goods', 'cash'],
      due: afterApproval(0),
    });

    expect(sut.methods).toEqual(['cash', 'goods']);
  });

  it.each([
    ['no method', { methods: [] }],
    ['a repeated method', { methods: ['cash', 'cash'] }],
    ['a fixed amount of zero', { amount: rials(0n) }],
    ['a percentage of 0', { amount: percent(0) }],
    ['a percentage over 100', { amount: percent(101) }],
    ['a fractional percentage', { amount: percent(12.5) }],
    ['negative days', { due: afterApproval(-1) }],
    ['delivery 0', { due: afterDelivery(1, 0) }],
  ])('refuses %s', (_case, overrides) => {
    expect(() =>
      SettlementTerm.of({
        prepayment: false,
        amount: REMAINDER,
        methods: ['cash'],
        due: afterApproval(0),
        ...(overrides as object),
      }),
    ).toThrow();
  });
});
