import { CalendarDate } from './calendar-date.vo';
import { DeliverySchedule } from './delivery-schedule';
import {
  PaymentMethod,
  SettlementTerm,
  TermAmount,
  TermDue,
} from './settlement-term';
import { SettlementTerms } from './settlement-terms';
import { proposeAddOnTerms } from './terms-proposal';

const M = 1_000_000n;
const REMAINDER: TermAmount = { kind: 'remainder' };

const AFTER_APPROVAL: TermDue = { basis: 'after-approval', days: 3 };

function rials(amount: bigint): TermAmount {
  return { kind: 'fixed', rials: amount };
}

function percent(value: number): TermAmount {
  return { kind: 'percentage', percent: value };
}

function term(
  amount: TermAmount,
  due: TermDue = AFTER_APPROVAL,
  methods: PaymentMethod[] = ['cash'],
  prepayment = false,
): SettlementTerm {
  return SettlementTerm.of({ prepayment, amount, methods, due });
}

function propose(
  terms: SettlementTerm[],
  deliveries = DeliverySchedule.none(),
) {
  return proposeAddOnTerms(
    { terms: SettlementTerms.of(terms), finalAmount: 100n * M },
    { finalAmount: 20n * M, deliveries },
  )!;
}

function amounts(terms: TermAmount[]) {
  return propose(terms.map((amount) => term(amount))).map(
    (each) => each.amount,
  );
}

describe('proposeAddOnTerms (design §5.5)', () => {
  it('scales the fixed amounts by the two final amounts, keeping the remainder', () => {
    expect(amounts([rials(30n * M), rials(35n * M), REMAINDER])).toEqual([
      rials(6n * M),
      rials(7n * M),
      REMAINDER,
    ]);
  });

  it('makes the last term the remainder when none is, so the total is exact', () => {
    expect(amounts([rials(30n * M), rials(70n * M)])).toEqual([
      rials(6n * M),
      REMAINDER,
    ]);
    expect(amounts([percent(30), percent(50)])).toEqual([
      percent(30),
      REMAINDER,
    ]);
  });

  it('copies percentages that already make the whole', () => {
    expect(amounts([percent(30), percent(70)])).toEqual([
      percent(30),
      percent(70),
    ]);
  });

  it('rounds a scaled amount down, but never below 1 Rial', () => {
    expect(amounts([rials(9n), rials(4n), REMAINDER])).toEqual([
      rials(1n),
      rials(1n),
      REMAINDER,
    ]);
  });

  it.each([
    ['comes to nothing now', [rials(30n * M), REMAINDER], 0n],
    [
      'is less than its fixed amounts now',
      [rials(60n * M), rials(70n * M), REMAINDER],
      100n * M,
    ],
    [
      'leaves nothing to its remainder now',
      [rials(100n * M), REMAINDER],
      100n * M,
    ],
    [
      'is less than its terms now, none of them the remainder',
      [rials(60n * M), rials(50n * M)],
      100n * M,
    ],
  ])('offers nothing from an original that %s', (_, terms, finalAmount) => {
    expect(
      proposeAddOnTerms(
        {
          terms: SettlementTerms.of(terms.map((amount) => term(amount))),
          finalAmount,
        },
        { finalAmount: 20n * M, deliveries: DeliverySchedule.none() },
      ),
    ).toBeNull();
  });

  it('copies the prepayment, the methods and an after-approval term’s days', () => {
    const [proposed] = propose([
      term(
        percent(100),
        { basis: 'after-approval', days: 5 },
        ['cash', 'cheque'],
        true,
      ),
    ]);

    expect(proposed).toEqual({
      prepayment: true,
      amount: percent(100),
      methods: ['cash', 'cheque'],
      due: {
        basis: 'after-approval',
        date: null,
        days: 5,
        deliveryNumber: null,
      },
    });
  });

  it('leaves a fixed date empty', () => {
    const [proposed] = propose([
      term(REMAINDER, {
        basis: 'date',
        date: CalendarDate.fromString('2027-01-10'),
      }),
    ]);

    expect(proposed.due).toEqual({
      basis: 'date',
      date: null,
      days: null,
      deliveryNumber: null,
    });
  });

  it.each([
    ['has no such delivery', DeliverySchedule.none(), null],
    ['has it', DeliverySchedule.of([{ number: 1, date: null, note: null }]), 1],
  ])(
    'keeps an after-invoice term’s days, and its delivery only when the add-on %s',
    (_, deliveries, deliveryNumber) => {
      const [proposed] = propose(
        [
          term(REMAINDER, {
            basis: 'after-invoice',
            days: 30,
            deliveryNumber: 1,
          }),
        ],
        deliveries,
      );

      expect(proposed.due).toEqual({
        basis: 'after-invoice',
        date: null,
        days: 30,
        deliveryNumber,
      });
    },
  );
});
