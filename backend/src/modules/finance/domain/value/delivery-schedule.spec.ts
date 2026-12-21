import { DeliveryDateBeforeProforma } from '../exceptions/delivery-date-before-proforma.exception';
import { DeliveryInUse } from '../exceptions/delivery-in-use.exception';
import { CalendarDate } from './calendar-date.vo';
import { DeliverySchedule } from './delivery-schedule';
import { SettlementTerm } from './settlement-term';
import { SettlementTerms } from './settlement-terms';

const PROFORMA_DATE = CalendarDate.fromString('2026-11-29');

function date(value: string): CalendarDate {
  return CalendarDate.fromString(value);
}

function usingDelivery(number: number): SettlementTerms {
  return SettlementTerms.of([
    SettlementTerm.of({
      prepayment: true,
      amount: { kind: 'percentage', percent: 30 },
      methods: ['cash'],
      due: { basis: 'after-approval', days: 3 },
    }),
    SettlementTerm.of({
      prepayment: false,
      amount: { kind: 'remainder' },
      methods: ['cheque'],
      due: { basis: 'after-delivery', days: 15, deliveryNumber: number },
    }),
  ]);
}

/** What `act` throws; fails the spec when it throws nothing. */
function thrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  throw new Error('Expected a refusal, but nothing was thrown');
}

describe('DeliverySchedule', () => {
  it('lists its deliveries by number, a note trimmed and a blank one as none', () => {
    const sut = DeliverySchedule.of([
      { number: 2, date: null, note: '  ' },
      { number: 1, date: date('2026-12-26'), note: ' مرحله اول ' },
    ]);

    expect(sut.list()).toEqual([
      { number: 1, date: date('2026-12-26'), note: 'مرحله اول' },
      { number: 2, date: null, note: null },
    ]);
  });

  it('refuses two deliveries of one number', () => {
    expect(() =>
      DeliverySchedule.of([
        { number: 1, date: null, note: null },
        { number: 1, date: null, note: null },
      ]),
    ).toThrow('delivery number');
  });

  describe('refusals', () => {
    it('refuses a delivery dated before the pro-forma, but not on its date', () => {
      expect(() =>
        DeliverySchedule.of([
          { number: 1, date: date('2026-11-22'), note: null },
        ]).assertAcceptable(PROFORMA_DATE, null, 'ref-1'),
      ).toThrow(DeliveryDateBeforeProforma);
      expect(() =>
        DeliverySchedule.of([
          { number: 1, date: PROFORMA_DATE, note: null },
        ]).assertAcceptable(PROFORMA_DATE, null, 'ref-1'),
      ).not.toThrow();
    });

    it('refuses to leave out a delivery the terms use, naming it and the terms', () => {
      const sut = DeliverySchedule.of([
        { number: 1, date: date('2026-12-26'), note: null },
      ]);

      const refusal = thrownBy(() =>
        sut.assertAcceptable(PROFORMA_DATE, usingDelivery(2), 'ref-1'),
      );

      expect(refusal).toBeInstanceOf(DeliveryInUse);
      expect(refusal).toMatchObject({
        deliveryNumber: 2,
        termTitles: ['قسط 1'],
      });
    });

    it('lets a used delivery lose its date', () => {
      const sut = DeliverySchedule.of([{ number: 2, date: null, note: null }]);

      expect(() =>
        sut.assertAcceptable(PROFORMA_DATE, usingDelivery(2), 'ref-1'),
      ).not.toThrow();
    });
  });
});
