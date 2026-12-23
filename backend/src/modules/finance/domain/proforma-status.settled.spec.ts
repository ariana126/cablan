import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';

import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ProformaHasConvertedInvoices } from './exceptions/proforma-has-converted-invoices.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { SettlementNotEditable } from './exceptions/settlement-not-editable.exception';
import { SettlementTermsLockedByConversion } from './exceptions/settlement-terms-locked-by-conversion.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { DeliverySchedule } from './value/delivery-schedule';
import { LinkedInvoice } from './value/linked-invoice';
import { Obligation } from './value/obligation';
import { NOTHING_FREED } from './value/proforma-ending';
import {
  ActiveSettlement,
  SettledObligations,
} from './value/settled-obligations';
import { SettlementTerm } from './value/settlement-term';
import { SettlementTerms } from './value/settlement-terms';

/** A void and a close that nothing blocks, freeing nothing. */
const UNBLOCKED = { void: NOTHING_FREED, close: NOTHING_FREED };

// Area 4's §5.7 on area 3's example pro-forma 1405090801: an obligation
// with an active settlement never goes out.
const NOW = new Date('2026-12-31T06:30:00.000Z');

function context(settled = SettledObligations.none()): ProformaWriteContext {
  return {
    proforma: CONVERSION_PROFORMA,
    by: { userId: 'user-1', name: 'فرهادی' },
    at: NOW,
    settled,
    invoicesWithDecidedReturns: new Set<string>(),
  };
}

function settlementOn(
  obligation: Obligation,
  amount = 1_000_000n,
): ActiveSettlement {
  return {
    id: `settlement-of-${obligation.id.asString()}`,
    kind: 'allocation',
    accountDetailCode: '02/1/002',
    source: { document: 'proforma', reference: 'ref-1' },
    obligationId: obligation.id.asString(),
    amount,
    receiptReference: 'rcp-520-1',
    awaitedBounces: [],
    returnDecisionId: null,
    at: NOW,
  };
}

function settled(...obligations: Obligation[]): SettledObligations {
  return SettledObligations.underLock(
    obligations.map((each) => settlementOn(each)),
  );
}

function prepaymentOf(record: ProformaStatus): Obligation {
  return record
    .obligations()
    .find((each) => each.isActive() && each.termTitle === 'پیش‌پرداخت')!;
}

/** Converts `invoice` as proposed. */
function convert(record: ProformaStatus, invoice: LinkedInvoice): void {
  const proposal = record.proposeConversion(invoice, CONVERSION_PROFORMA);
  record.convertInvoice(
    record.version(),
    invoice,
    invoice.amountForProforma,
    {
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
    },
    null,
    context(),
  );
  record.releaseEvents();
}

const OTHER_TERMS = SettlementTerms.of([
  SettlementTerm.of({
    prepayment: true,
    amount: { kind: 'remainder' },
    methods: ['cash'],
    due: { basis: 'after-approval', days: 3 },
  }),
]);

const at = new Date('2026-12-03T06:30:00.000Z');

function converted() {
  const record = approvedWithBrdTerms(at);
  convert(record, linkedInvoice('10347', 20_000_000n));
  const firm = record
    .obligations()
    .filter((each) => each.isActive() && each.isFromConversion());
  return { record, firm };
}

const move = (
  record: ProformaStatus,
  ctx: ProformaWriteContext,
  expected: 'approved' | 'closed' = 'approved',
) => record.stepBack(expected, 'دلیل', ctx);

describe('ProformaStatus with settled obligations (area 4, design §5.7)', () => {
  // A void frees what paid it instead (area 7b, `proforma-status.endings.spec.ts`).
  describe('a step back', () => {
    it('is refused while an obligation has an active settlement, naming it', () => {
      const record = approvedWithBrdTerms(at);

      let refusal: unknown;
      try {
        move(record, context(settled(prepaymentOf(record))));
      } catch (error) {
        refusal = error;
      }

      expect(refusal).toBeInstanceOf(ObligationSettled);
      expect((refusal as ObligationSettled).titles).toEqual(['پیش‌پرداخت']);
      expect(record.version()).toBe(3);
      expect(record.releaseEvents()).toEqual([]);
    });

    it('is allowed once nothing is settled', () => {
      const record = approvedWithBrdTerms(at);

      move(record, context());

      expect(record.version()).toBe(4);
    });

    it('refuses to decide on settlements read without the customer lock', () => {
      const record = approvedWithBrdTerms(at);

      expect(() => move(record, context(SettledObligations.of([])))).toThrow(
        /without the customer lock/,
      );
      expect(record.version()).toBe(3);
    });

    it('is refused as not allowed first, from a status it never leaves', () => {
      const record = approvedWithBrdTerms(at);
      const prepayment = prepaymentOf(record);
      record.close('approved', 'دلیل', context(), NOTHING_FREED);

      expect(() =>
        move(record, context(settled(prepayment)), 'closed'),
      ).toThrow(ProformaMoveNotAllowed);
    });

    it('is refused as settled before it is refused for a converted invoice', () => {
      const record = approvedWithBrdTerms(at);
      convert(record, linkedInvoice('10347', 20_000_000n));

      expect(() =>
        move(record, context(settled(prepaymentOf(record)))),
      ).toThrow(ObligationSettled);
      expect(() => move(record, context())).toThrow(
        ProformaHasConvertedInvoices,
      );
    });
  });

  it('lets a pro-forma with a settled obligation close, its firm obligations staying owed', () => {
    const record = approvedWithBrdTerms(at);
    const prepayment = prepaymentOf(record);

    record.close(
      'approved',
      'دلیل',
      context(settled(prepayment)),
      NOTHING_FREED,
    );

    expect(record.status()).toBe('closed');
    expect(prepayment.isActive()).toBe(true);
  });

  it('lets a pro-forma with a settled obligation save its deliveries', () => {
    const record = approvedWithBrdTerms(at);
    const prepayment = prepaymentOf(record);

    record.saveDeliveries(
      3,
      DeliverySchedule.of([
        { number: 1, date: CalendarDate.fromString('2027-01-10'), note: null },
      ]),
      'دلیل',
      context(settled(prepayment)),
    );

    expect(record.version()).toBe(4);
    expect(prepayment.isActive()).toBe(true);
  });

  describe('a terms save while approved', () => {
    it('is refused while an obligation has an active settlement', () => {
      const record = approvedWithBrdTerms(at);

      expect(() =>
        record.saveTerms(
          3,
          OTHER_TERMS,
          'دلیل',
          context(settled(prepaymentOf(record))),
        ),
      ).toThrow(ObligationSettled);
    });

    it('is refused as settled after settlement-not-editable and before the conversion lock', () => {
      const closed = approvedWithBrdTerms(at);
      const prepayment = prepaymentOf(closed);
      closed.close('approved', 'دلیل', context(), NOTHING_FREED);
      expect(() =>
        closed.saveTerms(4, OTHER_TERMS, 'دلیل', context(settled(prepayment))),
      ).toThrow(SettlementNotEditable);

      const converted = approvedWithBrdTerms(at);
      convert(converted, linkedInvoice('10347', 20_000_000n));
      expect(() =>
        converted.saveTerms(
          4,
          OTHER_TERMS,
          null,
          context(settled(prepaymentOf(converted))),
        ),
      ).toThrow(ObligationSettled);
      expect(() =>
        converted.saveTerms(4, OTHER_TERMS, 'دلیل', context()),
      ).toThrow(SettlementTermsLockedByConversion);
    });
  });

  describe('undoing a conversion', () => {
    it('is refused while one of its firm obligations is settled, naming it by its invoice', () => {
      const { record, firm } = converted();

      let refusal: unknown;
      try {
        record.undoConversion(
          'inv-10347',
          4,
          'دلیل',
          '10347',
          context(settled(firm[0])),
        );
      } catch (error) {
        refusal = error;
      }

      expect(refusal).toBeInstanceOf(ObligationSettled);
      const named = (refusal as ObligationSettled).namedWith(
        new Map([['inv-10347', '10347']]),
      );
      expect(named.titles).toEqual([`${firm[0].termTitle} فاکتور 10347`]);
    });

    it('is not held by a settlement of another obligation of the pro-forma', () => {
      const { record } = converted();

      record.undoConversion(
        'inv-10347',
        4,
        'دلیل',
        '10347',
        context(settled(prepaymentOf(record))),
      );

      expect(record.activeConversions()).toEqual([]);
    });

    it('is refused as settled after not-approved and before the reason', () => {
      const { record, firm } = converted();

      expect(() =>
        record.undoConversion(
          'inv-10347',
          4,
          null,
          '10347',
          context(settled(firm[0])),
        ),
      ).toThrow(ObligationSettled);
      expect(() =>
        record.undoConversion('inv-10347', 4, null, '10347', context()),
      ).toThrow(ReasonRequired);
      record.close('approved', 'دلیل', context(), NOTHING_FREED);
      expect(() =>
        record.undoConversion(
          'inv-10347',
          5,
          'دلیل',
          '10347',
          context(settled(firm[0])),
        ),
      ).toThrow(ProformaNotApproved);
    });
  });

  describe('allowedMoves', () => {
    it('leaves out step back while an obligation has an active settlement, not a void that frees it (area 7b)', () => {
      const record = approvedWithBrdTerms(at);

      expect(
        record.allowedMoves(settled(prepaymentOf(record)), UNBLOCKED, false),
      ).toEqual(['void', 'close']);
      expect(
        record.allowedMoves(SettledObligations.none(), UNBLOCKED, false),
      ).toEqual(['step-back', 'void', 'close']);
    });
  });
});
