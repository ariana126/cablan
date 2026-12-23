import { InvoiceTermsChanged } from './events/invoice-terms-changed.event';
import { InvoiceTermsRegistered } from './events/invoice-terms-registered.event';
import { InvoiceTermsRemoved } from './events/invoice-terms-removed.event';
import { InvoiceAgreementChanged } from './exceptions/invoice-agreement-changed.exception';
import { InvoiceReturnDecided } from './exceptions/invoice-return-decided.exception';
import { InvoiceStillConverted } from './exceptions/invoice-still-converted.exception';
import { InvoiceTermsMissing } from './exceptions/invoice-terms-missing.exception';
import { InvoiceTermsTotalMismatch } from './exceptions/invoice-terms-total-mismatch.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { SalesInvoiceAmountChanged } from './exceptions/sales-invoice-amount-changed.exception';
import { SalesInvoiceNotFound } from './exceptions/sales-invoice-not-found.exception';
import {
  InvoiceAgreement,
  InvoiceWriteContext,
} from './invoice-agreement.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { InvoiceTerms } from './value/invoice-terms';
import { Obligation } from './value/obligation';
import { SettledObligations } from './value/settled-obligations';
import { UnlinkedInvoice } from './value/unlinked-invoice';

const REFERENCE = 'inv-10800';
const AMOUNT = 50_000_000n;
const NOW = new Date('2026-12-31T06:30:00.000Z');
const LATER = new Date('2026-12-31T07:30:00.000Z');
const BY = { userId: 'user-8', name: 'کریمی' };

/** The Gherkin's invoice 10800 of «پناهنده», dated 1405/10/03. */
function invoice(overrides: Partial<UnlinkedInvoice> = {}): UnlinkedInvoice {
  return {
    reference: REFERENCE,
    number: '10800',
    date: CalendarDate.fromString('2026-12-24'),
    customer: { detailCode: '02/5/700', name: 'پناهنده' },
    amount: AMOUNT,
    totalAmount: AMOUNT,
    ...overrides,
  };
}

function context(
  overrides: Partial<InvoiceWriteContext> = {},
): InvoiceWriteContext {
  return {
    invoice: invoice(),
    by: BY,
    at: NOW,
    settled: SettledObligations.none(),
    returnDecided: false,
    ...overrides,
  };
}

/** 40% on the invoice's day and the remainder 60 days later. */
const TWO_INSTALMENTS = InvoiceTerms.of([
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
const WHOLE = InvoiceTerms.of([
  {
    amount: { kind: 'remainder' },
    methods: ['cash'],
    due: { basis: 'after-invoice', days: 0 },
  },
]);
const TOO_LITTLE = InvoiceTerms.of([
  {
    amount: { kind: 'fixed', rials: 1n },
    methods: ['cash'],
    due: { basis: 'after-invoice', days: 0 },
  },
]);

/** An agreement with `TWO_INSTALMENTS` in force (version 1), events released. */
function withTerms(): InvoiceAgreement {
  const agreement = InvoiceAgreement.untouched(REFERENCE);
  agreement.saveTerms(
    { version: 0, amount: AMOUNT },
    TWO_INSTALMENTS,
    null,
    0n,
    context(),
  );
  agreement.releaseEvents();
  return agreement;
}

/** The first obligation of `agreement` paid 5,000,000, as read under the lock. */
function payingFirstOf(agreement: InvoiceAgreement): SettledObligations {
  return SettledObligations.underLock([
    {
      id: 'settlement-1',
      kind: 'allocation',
      accountDetailCode: '02/5/700',
      source: { document: 'invoice', reference: REFERENCE },
      obligationId: agreement.obligations()[0].id.asString(),
      amount: 5_000_000n,
      receiptReference: 'rcp-520-1',
      awaitedBounces: [],
      returnDecisionId: null,
      at: NOW,
    },
  ]);
}

function facts(obligation: Obligation) {
  return {
    title: obligation.termTitle,
    kind: obligation.kind,
    amount: obligation.amount,
    due: obligation.dueDate.asString(),
    state: obligation.state,
    outReason: obligation.outReason,
  };
}

describe('InvoiceAgreement', () => {
  describe('saving terms', () => {
    it('makes firm active obligations of the first terms, with no reason asked', () => {
      const sut = InvoiceAgreement.untouched(REFERENCE);

      sut.saveTerms(
        { version: 0, amount: AMOUNT },
        TWO_INSTALMENTS,
        null,
        0n,
        context(),
      );

      expect(sut.obligations().map((each) => facts(each))).toEqual([
        {
          title: 'قسط 1',
          kind: 'firm',
          amount: 20_000_000n,
          due: '2026-12-24',
          state: 'active',
          outReason: null,
        },
        {
          title: 'قسط 2',
          kind: 'firm',
          amount: 30_000_000n,
          due: '2027-02-22',
          state: 'active',
          outReason: null,
        },
      ]);
      expect(sut.version()).toBe(1);
      expect(sut.activeTotal()).toBe(50_000_000n);
      expect(sut.terms()).toBe(TWO_INSTALMENTS);
      expect(sut.history()).toEqual([
        { action: 'register-terms', by: BY, at: NOW, reason: null },
      ]);
    });

    it('records the first terms as registered', () => {
      const sut = InvoiceAgreement.untouched(REFERENCE);

      sut.saveTerms({ version: 0, amount: AMOUNT }, WHOLE, null, 0n, context());

      expect(sut.releaseEvents()).toEqual([
        new InvoiceTermsRegistered(REFERENCE, '10800', 'پناهنده', null, null, [
          {
            title: 'قسط 1',
            prepayment: false,
            amountKind: 'remainder',
            amount: null,
            methods: ['cash'],
            dueBasis: 'after-invoice',
            dueDate: null,
            dueDays: 0,
            deliveryNumber: null,
          },
        ]),
      ]);
    });

    it('takes the old obligations out when changed, and derives new ones', () => {
      const sut = withTerms();

      sut.saveTerms(
        { version: 1, amount: AMOUNT },
        WHOLE,
        '  توافق جدید ',
        0n,
        context({ at: LATER }),
      );

      expect(sut.obligations().map((each) => facts(each))).toEqual([
        expect.objectContaining({ state: 'out', outReason: 'terms-changed' }),
        expect.objectContaining({ state: 'out', outReason: 'terms-changed' }),
        expect.objectContaining({
          title: 'قسط 1',
          amount: 50_000_000n,
          state: 'active',
        }),
      ]);
      expect(sut.version()).toBe(2);
      expect(sut.history().at(-1)).toEqual({
        action: 'change-terms',
        by: BY,
        at: LATER,
        reason: 'توافق جدید',
      });
      const [event] = sut.releaseEvents();
      expect(event).toBeInstanceOf(InvoiceTermsChanged);
      expect(event).toMatchObject({
        reason: 'توافق جدید',
        before: [{ title: 'قسط 1', amount: '40' }, { title: 'قسط 2' }],
        after: [{ title: 'قسط 1' }],
      });
    });

    it('derives again against the amount the sales data gives now', () => {
      const sut = withTerms();

      sut.saveTerms(
        { version: 1, amount: 60_000_000n },
        TWO_INSTALMENTS,
        'اصلاح مبلغ',
        0n,
        context({
          invoice: invoice({ amount: 60_000_000n, totalAmount: 60_000_000n }),
        }),
      );

      expect(sut.activeTotal()).toBe(60_000_000n);
    });

    it.each<[string, UnlinkedInvoice | null]>([
      ['not in the sales data', null],
      ['with nothing unlinked', invoice({ amount: 0n })],
    ])('refuses an invoice %s', (_case, now) => {
      const sut = InvoiceAgreement.untouched(REFERENCE);

      expect(() =>
        sut.saveTerms(
          { version: 9, amount: 0n },
          WHOLE,
          null,
          0n,
          context({ invoice: now }),
        ),
      ).toThrow(SalesInvoiceNotFound);
    });

    it('refuses another version than the current one, ahead of a changed amount', () => {
      expect(() =>
        withTerms().saveTerms(
          { version: 0, amount: 1n },
          WHOLE,
          'x',
          0n,
          context(),
        ),
      ).toThrow(InvoiceAgreementChanged);
    });

    it('refuses an amount the sales data changed, ahead of a settled obligation', () => {
      const sut = withTerms();

      expect(() =>
        sut.saveTerms(
          { version: 1, amount: 1n },
          WHOLE,
          'x',
          0n,
          context({ settled: payingFirstOf(sut) }),
        ),
      ).toThrow(SalesInvoiceAmountChanged);
    });

    it('refuses while an obligation is settled, naming it, ahead of a conversion', () => {
      const sut = withTerms();

      const save = () =>
        sut.saveTerms(
          { version: 1, amount: AMOUNT },
          WHOLE,
          null,
          AMOUNT,
          context({ settled: payingFirstOf(sut) }),
        );

      expect(save).toThrow(ObligationSettled);
      expect(save).toThrow(
        expect.objectContaining({ titles: ['قسط 1'] }) as Error,
      );
    });

    it('refuses while a return of the invoice is decided, ahead of a conversion', () => {
      expect(() =>
        withTerms().saveTerms(
          { version: 1, amount: AMOUNT },
          WHOLE,
          null,
          AMOUNT,
          context({ returnDecided: true }),
        ),
      ).toThrow(InvoiceReturnDecided);
    });

    it('refuses for a settled obligation ahead of a decided return', () => {
      const sut = withTerms();

      expect(() =>
        sut.saveTerms(
          { version: 1, amount: AMOUNT },
          WHOLE,
          null,
          0n,
          context({ settled: payingFirstOf(sut), returnDecided: true }),
        ),
      ).toThrow(ObligationSettled);
    });

    it('refuses an invoice still converted on a pro-forma, ahead of a missing reason', () => {
      expect(() =>
        withTerms().saveTerms(
          { version: 1, amount: AMOUNT },
          WHOLE,
          null,
          20_000_000n,
          context(),
        ),
      ).toThrow(InvoiceStillConverted);
    });

    it('accepts terms for the part no conversion covers', () => {
      const sut = InvoiceAgreement.untouched(REFERENCE);

      sut.saveTerms(
        { version: 0, amount: 30_000_000n },
        WHOLE,
        null,
        20_000_000n,
        context({ invoice: invoice({ amount: 30_000_000n }) }),
      );

      expect(sut.activeTotal()).toBe(30_000_000n);
    });

    it('needs a reason to change terms in force, ahead of the terms’ own refusals', () => {
      expect(() =>
        withTerms().saveTerms(
          { version: 1, amount: AMOUNT },
          TOO_LITTLE,
          ' ',
          0n,
          context(),
        ),
      ).toThrow(ReasonRequired);
    });

    it('refuses terms that do not add up, leaving everything as it was', () => {
      const sut = withTerms();

      expect(() =>
        sut.saveTerms(
          { version: 1, amount: AMOUNT },
          TOO_LITTLE,
          'x',
          0n,
          context(),
        ),
      ).toThrow(InvoiceTermsTotalMismatch);
      expect(sut.version()).toBe(1);
      expect(sut.activeTotal()).toBe(AMOUNT);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('registers terms again after a removal, with no reason asked', () => {
      const sut = withTerms();
      sut.removeTerms(1, 'اشتباه', context());

      sut.saveTerms({ version: 2, amount: AMOUNT }, WHOLE, null, 0n, context());

      expect(sut.history().map((entry) => entry.action)).toEqual([
        'register-terms',
        'remove-terms',
        'register-terms',
      ]);
    });
  });

  describe('removing the terms', () => {
    it('takes every obligation out and leaves no terms', () => {
      const sut = withTerms();

      sut.removeTerms(1, 'ثبت اشتباه', context({ at: LATER }));

      expect(sut.terms()).toBeNull();
      expect(sut.activeTotal()).toBe(0n);
      expect(sut.obligations().map((each) => each.outReason)).toEqual([
        'terms-changed',
        'terms-changed',
      ]);
      expect(sut.version()).toBe(2);
      expect(sut.history().at(-1)).toEqual({
        action: 'remove-terms',
        by: BY,
        at: LATER,
        reason: 'ثبت اشتباه',
      });
      expect(sut.releaseEvents()).toEqual([
        new InvoiceTermsRemoved(REFERENCE, '10800', 'پناهنده', 'ثبت اشتباه'),
      ]);
    });

    it('works when the sales data no longer holds the invoice', () => {
      const sut = withTerms();

      sut.removeTerms(1, 'حذف از نوسا', context({ invoice: null }));

      expect(sut.releaseEvents()).toEqual([
        new InvoiceTermsRemoved(REFERENCE, null, null, 'حذف از نوسا'),
      ]);
    });

    it('refuses an invoice with no record', () => {
      expect(() =>
        InvoiceAgreement.untouched(REFERENCE).removeTerms(5, 'x', context()),
      ).toThrow(SalesInvoiceNotFound);
    });

    it('refuses another version than the current one, ahead of missing terms', () => {
      const sut = withTerms();
      sut.removeTerms(1, 'x', context());

      expect(() => sut.removeTerms(1, 'x', context())).toThrow(
        InvoiceAgreementChanged,
      );
    });

    it('refuses when there are no terms in force', () => {
      const sut = withTerms();
      sut.removeTerms(1, 'x', context());

      expect(() => sut.removeTerms(2, null, context())).toThrow(
        InvoiceTermsMissing,
      );
    });

    it('refuses while an obligation is settled, ahead of a missing reason', () => {
      const sut = withTerms();

      expect(() =>
        sut.removeTerms(1, null, context({ settled: payingFirstOf(sut) })),
      ).toThrow(ObligationSettled);
    });

    it('refuses while a return of the invoice is decided, ahead of a missing reason', () => {
      expect(() =>
        withTerms().removeTerms(1, null, context({ returnDecided: true })),
      ).toThrow(InvoiceReturnDecided);
    });

    it('needs a reason', () => {
      expect(() => withTerms().removeTerms(1, null, context())).toThrow(
        ReasonRequired,
      );
    });
  });

  it('decides on no settlements read without the lock', () => {
    const unlocked = context({ settled: SettledObligations.of([]) });

    expect(() =>
      withTerms().saveTerms(
        { version: 1, amount: AMOUNT },
        WHOLE,
        'x',
        0n,
        unlocked,
      ),
    ).toThrow(/without the lock/);
    expect(() => withTerms().removeTerms(1, 'x', unlocked)).toThrow(
      /without the lock/,
    );
  });

  it('refuses a stored record with active obligations and no terms', () => {
    const agreement = withTerms();

    expect(() =>
      InvoiceAgreement.fromPersistence({
        reference: REFERENCE,
        terms: null,
        obligations: agreement.obligations(),
        history: agreement.history(),
      }),
    ).toThrow(/no terms/);
  });
});
