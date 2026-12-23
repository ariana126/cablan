import { ProformaApproved } from './events/proforma-approved.event';
import { ProformaClosed } from './events/proforma-closed.event';
import { ProformaReopened } from './events/proforma-reopened.event';
import { ProformaSteppedBack } from './events/proforma-stepped-back.event';
import { ProformaVoided } from './events/proforma-voided.event';
import { ApprovalDateBeforeProforma } from './exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from './exceptions/approval-date-in-future.exception';
import { ProformaExpired } from './exceptions/proforma-expired.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { CalendarDate } from './value/calendar-date.vo';
import { DeliverySchedule } from './value/delivery-schedule';
import { NOTHING_FREED } from './value/proforma-ending';
import { ProformaSummary } from './value/proforma-summary';
import { SettledObligations } from './value/settled-obligations';

/** A void and a close that nothing blocks, freeing nothing. */
const UNBLOCKED = { void: NOTHING_FREED, close: NOTHING_FREED };

// 2026-12-20 10:00 in Tehran.
const NOW = new Date('2026-12-20T06:30:00.000Z');
const TODAY = '2026-12-20';

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405091401',
    date: CalendarDate.fromString('2026-12-05'),
    validUntil: CalendarDate.fromString('2026-12-31'),
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 168_520_000n,
    paymentTerms: { method: null, description: null },
    ...overrides,
  };
}

function context(
  overrides: Partial<ProformaWriteContext> = {},
): ProformaWriteContext {
  return {
    proforma: proforma(),
    by: { userId: 'user-1', name: 'کریمی' },
    at: NOW,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: new Set<string>(),
    ...overrides,
  };
}

function date(value: string): CalendarDate {
  return CalendarDate.fromString(value);
}

function approved(approvalDate = '2026-12-18'): ProformaStatus {
  const status = ProformaStatus.untouched('ref-1');
  status.approve('awaiting', date(approvalDate), context());
  status.releaseEvents();
  return status;
}

// A stored record with no terms, deliveries or obligations (area 2).
const NO_SETTLEMENT = {
  terms: null,
  deliveries: DeliverySchedule.none(),
  obligations: [],
  conversions: [],
};

// Loading a stored record with these fields, deferred so a refusal can be expected.
function stored(
  status: 'awaiting' | 'approved' | 'void' | 'closed',
  approvalDate: string | null,
  statusBeforeClosing: 'awaiting' | 'approved' | null,
) {
  return () =>
    ProformaStatus.fromPersistence({
      reference: 'ref-1',
      status,
      approvalDate: approvalDate === null ? null : date(approvalDate),
      statusBeforeClosing,
      moves: [],
      ...NO_SETTLEMENT,
    });
}

describe('ProformaStatus', () => {
  describe('an untouched pro-forma', () => {
    it('is awaiting, with no approval date, no moves and approve or void allowed', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(sut.reference()).toBe('ref-1');
      expect(sut.status()).toBe('awaiting');
      expect(sut.approvalDate()).toBeNull();
      expect(sut.moves()).toEqual([]);
      expect(
        sut.allowedMoves(SettledObligations.none(), UNBLOCKED, false),
      ).toEqual(['approve', 'void']);
    });
  });

  describe('approve', () => {
    it('approves an awaiting pro-forma on the date given, recording who and when', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve('awaiting', date('2026-12-18'), context());

      expect(sut.status()).toBe('approved');
      expect(sut.approvalDate()?.asString()).toBe('2026-12-18');
      expect(sut.moves()).toEqual([
        {
          move: 'approve',
          fromStatus: 'awaiting',
          toStatus: 'approved',
          by: { userId: 'user-1', name: 'کریمی' },
          at: NOW,
          reason: null,
          approvalDate: date('2026-12-18'),
          invoiceReference: null,
        },
      ]);
      expect(
        sut.allowedMoves(SettledObligations.none(), UNBLOCKED, false),
      ).toEqual(['step-back', 'void', 'close']);
    });

    it('approves on today, in Tehran, when no date is given', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve('awaiting', null, context());

      expect(sut.approvalDate()?.asString()).toBe(TODAY);
    });

    it('records one event with the move, the approval date and the pro-forma as it stood', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve('awaiting', date('2026-12-18'), context());

      const events = sut.releaseEvents();
      expect(events).toStrictEqual([
        new ProformaApproved(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          'awaiting',
          'approved',
          null,
          '2026-12-18',
        ),
      ]);
    });

    it('carries no customer name for a pro-forma of an unknown customer', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve(
        'awaiting',
        null,
        context({ proforma: proforma({ customer: null }) }),
      );

      expect(sut.releaseEvents()).toEqual([
        expect.objectContaining({ customerName: null }),
      ]);
    });

    it('accepts today and the pro-forma’s own date and its last valid day', () => {
      for (const day of ['2026-12-05', TODAY]) {
        const sut = ProformaStatus.untouched('ref-1');
        sut.approve('awaiting', date(day), context());
        expect(sut.status()).toBe('approved');
      }
      const lastDay = ProformaStatus.untouched('ref-1');
      lastDay.approve(
        'awaiting',
        date('2026-12-15'),
        context({
          proforma: proforma({ validUntil: date('2026-12-15') }),
        }),
      );
      expect(lastDay.status()).toBe('approved');
    });

    it('refuses an approval date after today', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.approve('awaiting', date('2026-12-21'), context()),
      ).toThrow(ApprovalDateInFuture);
      expect(sut.status()).toBe('awaiting');
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('refuses an approval date before the pro-forma’s own date', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.approve('awaiting', date('2026-12-04'), context()),
      ).toThrow(ApprovalDateBeforeProforma);
    });

    it('refuses an approval date after the validity date, as expired', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.approve(
          'awaiting',
          date('2026-12-16'),
          context({ proforma: proforma({ validUntil: date('2026-12-15') }) }),
        ),
      ).toThrow(ProformaExpired);
    });

    it('goes by the approval date, not today: one dated while valid is approved', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve(
        'awaiting',
        date('2026-12-10'),
        context({ proforma: proforma({ validUntil: date('2026-12-15') }) }),
      );

      expect(sut.status()).toBe('approved');
    });

    it('is refused as expired today when no date is given and validity has passed', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.approve(
          'awaiting',
          null,
          context({ proforma: proforma({ validUntil: date('2026-12-19') }) }),
        ),
      ).toThrow(ProformaExpired);
    });

    it('is not blocked by a missing validity date or detail code', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.approve(
        'awaiting',
        null,
        context({ proforma: proforma({ validUntil: null, customer: null }) }),
      );

      expect(sut.status()).toBe('approved');
    });

    it('is not allowed on an approved pro-forma', () => {
      const sut = approved();

      expect(() => sut.approve('approved', null, context())).toThrow(
        ProformaMoveNotAllowed,
      );
    });
  });

  describe('the status the user saw', () => {
    it('refuses a move when the status moved meanwhile, before any other check', () => {
      const sut = approved();

      expect(() =>
        sut.voidProforma('awaiting', '', context(), NOTHING_FREED),
      ).toThrow(ProformaStatusChanged);
      expect(() =>
        sut.approve('awaiting', date('2030-01-01'), context()),
      ).toThrow(ProformaStatusChanged);
      expect(sut.status()).toBe('approved');
      expect(sut.moves()).toHaveLength(1);
    });
  });

  describe('step back', () => {
    it('returns an approved pro-forma to awaiting and clears its approval date', () => {
      const sut = approved();

      sut.stepBack('approved', '  مشتری انصراف داد  ', context());

      expect(sut.status()).toBe('awaiting');
      expect(sut.approvalDate()).toBeNull();
      expect(sut.moves()[1]).toEqual(
        expect.objectContaining({
          move: 'step-back',
          fromStatus: 'approved',
          toStatus: 'awaiting',
          reason: 'مشتری انصراف داد',
          approvalDate: null,
        }),
      );
      expect(sut.releaseEvents()).toStrictEqual([
        new ProformaSteppedBack(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          'approved',
          'awaiting',
          'مشتری انصراف داد',
          null,
        ),
      ]);
    });

    it('is not allowed on an awaiting pro-forma', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() => sut.stepBack('awaiting', 'دلیل', context())).toThrow(
        ProformaMoveNotAllowed,
      );
    });

    it.each([null, '', ' '.repeat(3)])(
      'requires a reason, refusing %p',
      (reason) => {
        const sut = approved();

        expect(() => sut.stepBack('approved', reason, context())).toThrow(
          ReasonRequired,
        );
        expect(sut.status()).toBe('approved');
      },
    );

    it('checks whether the move is allowed before the reason', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() => sut.stepBack('awaiting', null, context())).toThrow(
        ProformaMoveNotAllowed,
      );
    });
  });

  describe('void', () => {
    it('voids an awaiting pro-forma, leaving reopen as the one move', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.voidProforma('awaiting', 'مشتری منصرف شد', context(), NOTHING_FREED);

      expect(sut.status()).toBe('void');
      expect(
        sut.allowedMoves(SettledObligations.none(), UNBLOCKED, false),
      ).toEqual(['reopen']);
      expect(sut.releaseEvents()).toStrictEqual([
        new ProformaVoided(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          'awaiting',
          'void',
          'مشتری منصرف شد',
          null,
        ),
      ]);
    });

    it('voids an approved pro-forma', () => {
      const sut = approved();

      sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);

      expect(sut.status()).toBe('void');
    });

    it('stays open on an expired pro-forma', () => {
      const sut = ProformaStatus.untouched('ref-1');

      sut.voidProforma(
        'awaiting',
        'دلیل',
        context({ proforma: proforma({ validUntil: date('2026-12-01') }) }),
        NOTHING_FREED,
      );

      expect(sut.status()).toBe('void');
    });

    it('requires a reason', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.voidProforma('awaiting', ' ', context(), NOTHING_FREED),
      ).toThrow(ReasonRequired);
    });
  });

  describe('close', () => {
    it('closes an approved pro-forma', () => {
      const sut = approved();

      sut.close('approved', 'تسویه شد', context(), NOTHING_FREED);

      expect(sut.status()).toBe('closed');
      expect(
        sut.allowedMoves(SettledObligations.none(), UNBLOCKED, false),
      ).toEqual(['reopen']);
      expect(sut.releaseEvents()).toStrictEqual([
        new ProformaClosed(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          'approved',
          'closed',
          'تسویه شد',
          null,
        ),
      ]);
    });

    it('is not allowed on an awaiting pro-forma', () => {
      const sut = ProformaStatus.untouched('ref-1');

      expect(() =>
        sut.close('awaiting', 'دلیل', context(), NOTHING_FREED),
      ).toThrow(ProformaMoveNotAllowed);
    });
  });

  describe('reopen', () => {
    it('returns a void voided from awaiting to awaiting', () => {
      const sut = ProformaStatus.untouched('ref-1');
      sut.voidProforma('awaiting', 'دلیل', context(), NOTHING_FREED);

      sut.reopen('void', 'اشتباه بود', context(), false);

      expect(sut.status()).toBe('awaiting');
      expect(sut.approvalDate()).toBeNull();
    });

    it('returns a void voided from approved to approved, with its earlier approval date', () => {
      const sut = approved('2026-12-18');
      sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);

      sut.reopen('void', 'اشتباه بود', context(), false);

      expect(sut.status()).toBe('approved');
      expect(sut.approvalDate()?.asString()).toBe('2026-12-18');
      expect(sut.releaseEvents()).toEqual([
        expect.any(ProformaVoided),
        new ProformaReopened(
          'ref-1',
          '1405091401',
          'بازرگانی آرین سیم',
          'void',
          'approved',
          'اشتباه بود',
          null,
        ),
      ]);
    });

    it('returns a closed pro-forma to approved with its earlier approval date, even expired', () => {
      const sut = approved('2026-12-18');
      sut.close('approved', 'دلیل', context(), NOTHING_FREED);

      sut.reopen(
        'closed',
        'اشتباه بود',
        context({ proforma: proforma({ validUntil: date('2026-12-19') }) }),
        false,
      );

      expect(sut.status()).toBe('approved');
      expect(sut.approvalDate()?.asString()).toBe('2026-12-18');
    });

    it('is not allowed on an open pro-forma', () => {
      expect(() =>
        ProformaStatus.untouched('ref-1').reopen(
          'awaiting',
          'دلیل',
          context(),
          false,
        ),
      ).toThrow(ProformaMoveNotAllowed);
      expect(() =>
        approved().reopen('approved', 'دلیل', context(), false),
      ).toThrow(ProformaMoveNotAllowed);
    });

    it('requires a reason', () => {
      const sut = approved();
      sut.close('approved', 'دلیل', context(), NOTHING_FREED);

      expect(() => sut.reopen('closed', null, context(), false)).toThrow(
        ReasonRequired,
      );
    });
  });

  describe('a long reason', () => {
    it('refuses one over 500 characters, once trimmed, as a plain error', () => {
      const sut = approved();

      expect(() =>
        sut.stepBack('approved', `  ${'ا'.repeat(501)}  `, context()),
      ).toThrow('500');
      sut.stepBack('approved', `  ${'ا'.repeat(500)}  `, context());
      expect(sut.status()).toBe('awaiting');
    });
  });

  describe('moves since load', () => {
    it('are the moves made after the record was loaded', () => {
      const sut = ProformaStatus.fromPersistence({
        reference: 'ref-1',
        status: 'approved',
        approvalDate: date('2026-12-18'),
        statusBeforeClosing: null,
        moves: [
          {
            move: 'approve',
            fromStatus: 'awaiting',
            toStatus: 'approved',
            by: { userId: 'user-1', name: 'کریمی' },
            at: NOW,
            reason: null,
            approvalDate: date('2026-12-18'),
          },
        ],
        ...NO_SETTLEMENT,
      });

      sut.close('approved', 'دلیل', context(), NOTHING_FREED);

      expect(sut.loadedMoveCount()).toBe(1);
      expect(sut.movesSinceLoad()).toEqual([
        expect.objectContaining({ move: 'close' }),
      ]);
    });
  });

  describe('a stored record', () => {
    it.each([
      ['void', null, null],
      ['closed', '2026-12-18', null],
      ['closed', null, 'awaiting'],
      ['approved', null, null],
    ] as const)(
      'is refused loudly when %s with approval date %s and status before %s',
      (status, approvalDate, statusBefore) => {
        expect(stored(status, approvalDate, statusBefore)).toThrow(/ref-1/);
      },
    );

    it.each([
      ['awaiting', null, null],
      ['approved', '2026-12-18', null],
      ['void', null, 'awaiting'],
      ['void', '2026-12-18', 'approved'],
      ['closed', '2026-12-18', 'approved'],
    ] as const)(
      'is loaded when %s with approval date %s and status before %s',
      (status, approvalDate, statusBefore) => {
        expect(stored(status, approvalDate, statusBefore)().status()).toBe(
          status,
        );
      },
    );
  });
});
