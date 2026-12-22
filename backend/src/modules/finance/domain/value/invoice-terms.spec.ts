import { InvoiceTermDueBeforeInvoice } from '../exceptions/invoice-term-due-before-invoice.exception';
import { InvoiceTermsTotalMismatch } from '../exceptions/invoice-terms-total-mismatch.exception';
import { SettlementAmountZero } from '../exceptions/settlement-amount-zero.exception';
import { SettlementRemainderZero } from '../exceptions/settlement-remainder-zero.exception';
import { SettlementTermsMultipleRemainders } from '../exceptions/settlement-terms-multiple-remainders.exception';
import { CalendarDate } from './calendar-date.vo';
import { InvoiceTerm, InvoiceTermDue, InvoiceTerms } from './invoice-terms';
import { TermAmount } from './settlement-term';

// The Gherkin's invoice 10800 of «پناهنده», dated 1405/10/03.
const INVOICE = {
  reference: 'inv-10800',
  date: CalendarDate.fromString('2026-12-24'),
  amount: 50_000_000n,
};
const REMAINDER: TermAmount = { kind: 'remainder' };

function rials(value: bigint): TermAmount {
  return { kind: 'fixed', rials: value };
}

function percent(value: number): TermAmount {
  return { kind: 'percentage', percent: value };
}

function after(days: number): InvoiceTermDue {
  return { basis: 'after-invoice', days };
}

function on(day: string): InvoiceTermDue {
  return { basis: 'date', date: CalendarDate.fromString(day) };
}

function term(amount: TermAmount, due: InvoiceTermDue = after(0)): InvoiceTerm {
  return { amount, methods: ['cash'], due };
}

describe('InvoiceTerms', () => {
  it('splits by percentage and remainder', () => {
    const sut = InvoiceTerms.of([
      { amount: percent(40), methods: ['cash'], due: after(0) },
      { amount: REMAINDER, methods: ['cheque'], due: after(60) },
    ]);

    expect(sut.resolve(INVOICE)).toEqual([
      {
        title: 'قسط 1',
        amount: 20_000_000n,
        dueDate: CalendarDate.fromString('2026-12-24'),
        methods: ['cash'],
      },
      {
        title: 'قسط 2',
        amount: 30_000_000n,
        dueDate: CalendarDate.fromString('2027-02-22'),
        methods: ['cheque'],
      },
    ]);
  });

  it('gives the last percentage the rounding', () => {
    const sut = InvoiceTerms.of([term(percent(33)), term(percent(67))]);

    expect(
      sut
        .resolve({ ...INVOICE, amount: 10_000_001n })
        .map((each) => each.amount),
    ).toEqual([3_300_000n, 6_700_001n]);
  });

  it('titles instalments in order', () => {
    const sut = InvoiceTerms.of([term(percent(40)), term(REMAINDER)]);

    expect(sut.titles()).toEqual(['قسط 1', 'قسط 2']);
  });

  it('lists the payment methods in the order they are shown', () => {
    const sut = InvoiceTerms.of([
      { ...term(REMAINDER), methods: ['cheque', 'cash'] },
    ]);

    expect(sut.list()[0].methods).toEqual(['cash', 'cheque']);
  });

  it('accepts terms adding up to the amount', () => {
    const sut = InvoiceTerms.of([
      term(rials(20_000_000n)),
      term(rials(30_000_000n)),
    ]);

    expect(() => sut.assertAcceptable(INVOICE)).not.toThrow();
  });

  it.each([49_999_999n, 50_000_001n])(
    'refuses a total below or above the amount: %s',
    (total) => {
      const sut = InvoiceTerms.of([term(rials(total))]);

      expect(() => sut.assertAcceptable(INVOICE)).toThrow(
        InvoiceTermsTotalMismatch,
      );
    },
  );

  it('refuses an instalment that comes to zero', () => {
    const sut = InvoiceTerms.of([term(percent(10)), term(percent(90))]);

    expect(() => sut.assertAcceptable({ ...INVOICE, amount: 7n })).toThrow(
      SettlementAmountZero,
    );
  });

  it('refuses two remainders', () => {
    const sut = InvoiceTerms.of([term(REMAINDER), term(REMAINDER)]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      SettlementTermsMultipleRemainders,
    );
  });

  it('refuses a remainder of nothing', () => {
    const sut = InvoiceTerms.of([term(rials(50_000_000n)), term(REMAINDER)]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      SettlementRemainderZero,
    );
  });

  it('refuses a remainder beside percentages reaching 100, though rounding leaves it something', () => {
    const sut = InvoiceTerms.of([
      term(percent(50)),
      term(percent(50)),
      term(REMAINDER),
    ]);

    expect(() => sut.assertAcceptable({ ...INVOICE, amount: 7n })).toThrow(
      SettlementRemainderZero,
    );
  });

  it('refuses a remainder below zero', () => {
    const sut = InvoiceTerms.of([term(rials(60_000_000n)), term(REMAINDER)]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      InvoiceTermsTotalMismatch,
    );
  });

  it('takes a fixed date on the invoice’s day', () => {
    const sut = InvoiceTerms.of([term(REMAINDER, on('2026-12-24'))]);

    expect(() => sut.assertAcceptable(INVOICE)).not.toThrow();
  });

  it('refuses a fixed date the day before the invoice', () => {
    const sut = InvoiceTerms.of([term(REMAINDER, on('2026-12-23'))]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      InvoiceTermDueBeforeInvoice,
    );
  });

  it('answers the first refusal of the contract when several apply', () => {
    const sut = InvoiceTerms.of([
      term(REMAINDER, on('2026-12-23')),
      term(REMAINDER),
      term(rials(60_000_000n)),
    ]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      SettlementTermsMultipleRemainders,
    );
  });

  it('answers a date before the invoice ahead of a wrong total', () => {
    const sut = InvoiceTerms.of([term(rials(1n), on('2026-12-23'))]);

    expect(() => sut.assertAcceptable(INVOICE)).toThrow(
      InvoiceTermDueBeforeInvoice,
    );
  });

  it.each<[string, InvoiceTerm[]]>([
    ['no term', []],
    ['a term with no method', [{ ...term(REMAINDER), methods: [] }]],
    ['days below 0', [term(REMAINDER, after(-1))]],
    ['a percentage above 100', [term(percent(101))]],
  ])('cannot be made of %s', (_case, terms) => {
    expect(() => InvoiceTerms.of(terms)).toThrow(Error);
  });
});
