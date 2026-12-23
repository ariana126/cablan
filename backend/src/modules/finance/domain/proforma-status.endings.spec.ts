import { prepaymentOf } from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';

import { ProformaClosed } from './events/proforma-closed.event';
import { ProformaVoided } from './events/proforma-voided.event';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ProformaChequeBounced } from './exceptions/proforma-cheque-bounced.exception';
import { ProformaHasConvertedInvoices } from './exceptions/proforma-has-converted-invoices.exception';
import { ProformaHasUnconvertedInvoices } from './exceptions/proforma-has-unconverted-invoices.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaReplaced } from './exceptions/proforma-replaced.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
import { ProformaWithoutDetailCode } from './exceptions/proforma-without-detail-code.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { LinkedInvoice } from './value/linked-invoice';
import { Obligation } from './value/obligation';
import {
  blockedEnding,
  EndingBlocker,
  EndingFacts,
  NOTHING_FREED,
} from './value/proforma-ending';
import {
  ActiveSettlement,
  SettledObligations,
} from './value/settled-obligations';

// Area 7b (design §5.1–§5.3) on its §5.2 example, pro-forma 1405090801:
// 100,000,000 with a 30,000,000 prepayment, and invoice 10347 of 20,000,000
// using 6,000,000 of it.
const M = 1_000_000n;
const NOW = new Date('2026-12-31T06:30:00.000Z');
const DETAIL_CODE = '02/1/002';
const INVOICE_10347 = linkedInvoice('10347', 20n * M);

function context(settled = SettledObligations.none()): ProformaWriteContext {
  return {
    proforma: CONVERSION_PROFORMA,
    by: { userId: 'user-1', name: 'فرهادی' },
    at: NOW,
    settled,
    invoicesWithDecidedReturns: new Set<string>(),
  };
}

function facts(overrides: Partial<EndingFacts> = {}): EndingFacts {
  return {
    linked: [],
    settled: SettledObligations.none(),
    detailCode: DETAIL_CODE,
    bouncedReceipts: new Set(),
    ...overrides,
  };
}

function paid(
  obligation: Obligation,
  amount: bigint,
  overrides: Partial<ActiveSettlement> = {},
): ActiveSettlement {
  return {
    id: `payment-of-${obligation.id.asString()}`,
    kind: 'allocation',
    accountDetailCode: DETAIL_CODE,
    source: { document: 'proforma', reference: 'ref-1' },
    obligationId: obligation.id.asString(),
    amount,
    receiptReference: 'rcp-520-1',
    awaitedBounces: [],
    returnDecisionId: null,
    at: NOW,
    ...overrides,
  };
}

function settledBy(...settlements: ActiveSettlement[]): SettledObligations {
  return SettledObligations.underLock(settlements);
}

function approved(): ProformaStatus {
  return approvedWithBrdTerms(NOW);
}

function convert(record: ProformaStatus, invoice: LinkedInvoice): void {
  record.convertInvoice(
    record.version(),
    invoice,
    invoice.amountForProforma,
    record.proposeConversion(invoice, CONVERSION_PROFORMA),
    null,
    context(),
  );
  record.releaseEvents();
}

function converted(invoice = INVOICE_10347): ProformaStatus {
  const record = approved();
  convert(record, invoice);
  return record;
}

function firmOfInvoice(record: ProformaStatus): Obligation {
  return record
    .obligations()
    .find((each) => each.isActive() && each.isFromConversion())!;
}

describe('ProformaStatus.endingBy', () => {
  it('releases, at a close, what the invoices left of the prepayment, freeing its paid part', () => {
    const sut = converted();
    const prepayment = prepaymentOf(sut);
    const settled = settledBy(paid(prepayment, 20n * M));

    const ending = sut.endingBy(
      'close',
      facts({ linked: [INVOICE_10347], settled }),
    );

    expect(ending).toEqual({
      blockedBy: null,
      rows: [
        {
          obligationId: prepayment.id.asString(),
          released: 24n * M,
          freed: 14n * M,
        },
      ],
      freed: [{ settlement: settled.list()[0], freed: 14n * M }],
      released: 24n * M,
      toCredit: 14n * M,
    });
  });

  it('counts only the active conversions as having used it', () => {
    const sut = converted();
    sut.undoConversion('inv-10347', 4, 'اشتباه', '10347', context());

    expect(sut.endingBy('close', facts()).released).toBe(30n * M);
  });

  it('still counts the share of an invoice whose goods were returned', () => {
    const sut = converted();
    const settled = settledBy(
      paid(firmOfInvoice(sut), 1n * M, {
        kind: 'return',
        receiptReference: null,
        returnDecisionId: 'decision-1',
      }),
    );

    expect(sut.endingBy('close', facts({ settled })).released).toBe(24n * M);
  });

  it('releases nothing at a close once the invoices used the whole prepayment', () => {
    const sut = converted(linkedInvoice('10350', 100n * M));

    expect(sut.endingBy('close', facts())).toEqual(NOTHING_FREED);
  });

  it('frees, at a void, everything that paid it and releases nothing', () => {
    const sut = approved();
    const prepayment = prepaymentOf(sut);
    const receipt = paid(prepayment, 20n * M, { id: 'receipt' });
    const credit = paid(prepayment, 5n * M, {
      id: 'credit',
      kind: 'credit-spend',
      receiptReference: null,
    });

    const ending = sut.endingBy(
      'void',
      facts({ settled: settledBy(receipt, credit) }),
    );

    expect(ending).toEqual({
      blockedBy: null,
      rows: [
        {
          obligationId: prepayment.id.asString(),
          released: 0n,
          freed: 25n * M,
        },
      ],
      freed: [
        { settlement: credit, freed: 5n * M },
        { settlement: receipt, freed: 20n * M },
      ],
      released: 0n,
      toCredit: 25n * M,
    });
  });

  it('does nothing to one awaiting approval, and is never blocked by an invoice', () => {
    const sut = ProformaStatus.untouched('ref-1');

    expect(
      sut.endingBy(
        'void',
        facts({ linked: [INVOICE_10347], detailCode: null }),
      ),
    ).toEqual(NOTHING_FREED);
  });

  it('does nothing in a status it can’t start from, so the move itself refuses', () => {
    const sut = approved();
    sut.voidProforma('approved', 'دلیل', context(), NOTHING_FREED);

    expect(sut.endingBy('close', facts({ linked: [INVOICE_10347] }))).toEqual(
      NOTHING_FREED,
    );
  });

  describe('is blocked', () => {
    it('at a void only, by a converted invoice', () => {
      const sut = converted();
      const given = facts({ linked: [INVOICE_10347] });

      expect(sut.endingBy('void', given)).toEqual(
        blockedEnding('converted-invoices'),
      );
      expect(sut.endingBy('close', given).blockedBy).toBeNull();
    });

    it.each(['void', 'close'] as const)(
      'at a %s by an invoice not converted, unless nothing of it is this pro-forma’s',
      (move) => {
        const sut = approved();

        expect(sut.endingBy(move, facts({ linked: [INVOICE_10347] }))).toEqual(
          blockedEnding('unconverted-invoice'),
        );
        expect(
          sut.endingBy(move, facts({ linked: [linkedInvoice('10360', 0n)] }))
            .blockedBy,
        ).toBeNull();
      },
    );

    it.each(['void', 'close'] as const)(
      'at a %s by payments on another customer’s account',
      (move) => {
        const sut = approved();
        const settled = settledBy(
          paid(prepaymentOf(sut), 1n * M, { accountDetailCode: '02/9/999' }),
        );

        expect(sut.endingBy(move, facts({ settled }))).toEqual(
          blockedEnding('other-account'),
        );
      },
    );

    it.each(['void', 'close'] as const)(
      'at a %s by a bounced cheque whose money it would free',
      (move) => {
        const sut = approved();
        const settled = settledBy(
          paid(prepaymentOf(sut), 8n * M, { receiptReference: 'chq-1' }),
        );

        expect(
          sut.endingBy(
            move,
            facts({ settled, bouncedReceipts: new Set(['chq-1']) }),
          ),
        ).toEqual(blockedEnding('bounced-cheque'));
      },
    );

    it('not at a close whose bounced cheque pays only what stays', () => {
      const sut = converted();
      const settled = settledBy(
        paid(prepaymentOf(sut), 6n * M, { receiptReference: 'chq-1' }),
      );

      const ending = sut.endingBy(
        'close',
        facts({ settled, bouncedReceipts: new Set(['chq-1']) }),
      );

      expect([ending.blockedBy, ending.released, ending.toCredit]).toEqual([
        null,
        24n * M,
        0n,
      ]);
    });

    it('at a close releasing something with no detail code to record it on', () => {
      const given = facts({ detailCode: null });

      expect(approved().endingBy('close', given)).toEqual(
        blockedEnding('no-detail-code'),
      );
      expect(approved().endingBy('void', given)).toEqual(NOTHING_FREED);
      expect(
        converted(linkedInvoice('10350', 100n * M)).endingBy('close', given),
      ).toEqual(NOTHING_FREED);
    });

    it('by the first of them that holds, in the contract’s order', () => {
      const sut = converted();
      const prepayment = prepaymentOf(sut);
      const here = paid(prepayment, 20n * M, { receiptReference: 'chq-1' });
      const bouncedReceipts = new Set(['chq-1']);
      const other = facts({
        linked: [linkedInvoice('10348', 1n)],
        settled: settledBy({ ...here, accountDetailCode: '02/9/999' }),
        detailCode: null,
        bouncedReceipts,
      });

      expect(sut.endingBy('void', other).blockedBy).toBe('converted-invoices');
      expect(sut.endingBy('close', other).blockedBy).toBe(
        'unconverted-invoice',
      );
      expect(sut.endingBy('close', { ...other, linked: [] }).blockedBy).toBe(
        'other-account',
      );
      expect(
        sut.endingBy(
          'close',
          facts({ settled: settledBy(here), bouncedReceipts }),
        ).blockedBy,
      ).toBe('bounced-cheque');
    });
  });
});

describe('ProformaStatus ended with payments', () => {
  it('voids a paid pro-forma, every obligation out as voided', () => {
    const sut = approved();
    const settled = settledBy(paid(prepaymentOf(sut), 20n * M));
    const ending = sut.endingBy('void', facts({ settled }));

    sut.voidProforma('approved', 'انصراف مشتری', context(settled), ending);

    expect(sut.status()).toBe('void');
    expect(sut.obligations().map((each) => each.outReason)).toEqual([
      'voided',
      'voided',
      'voided',
    ]);
  });

  it('never voids over a payment its ending does not free', () => {
    const sut = approved();
    const settled = settledBy(paid(prepaymentOf(sut), 20n * M));

    expect(() =>
      sut.voidProforma('approved', 'دلیل', context(settled), NOTHING_FREED),
    ).toThrow(ObligationSettled);
    expect(sut.status()).toBe('approved');
  });

  it('refuses to decide on settlements read without the customer lock', () => {
    expect(() =>
      approved().voidProforma(
        'approved',
        'دلیل',
        context(SettledObligations.of([])),
        NOTHING_FREED,
      ),
    ).toThrow(/without the customer lock/);
  });

  it('closes a paid pro-forma, its prepayment and invoice still counted and its forecasts out', () => {
    const sut = converted();
    const prepayment = prepaymentOf(sut);
    const settled = settledBy(paid(prepayment, 20n * M));
    const ending = sut.endingBy('close', facts({ settled }));

    sut.close('approved', 'تغییر سایز', context(settled), ending);

    expect(sut.status()).toBe('closed');
    expect([prepayment.isActive(), prepayment.amount]).toEqual([true, 30n * M]);
    expect(firmOfInvoice(sut).isActive()).toBe(true);
    expect(
      sut
        .obligations()
        .some((each) => each.kind === 'forecast' && each.isActive()),
    ).toBe(false);
  });

  it('shows no mismatch once closed and reopened', () => {
    const sut = converted();
    const settled = settledBy(paid(prepaymentOf(sut), 20n * M));
    const ending = sut.endingBy('close', facts({ settled }));
    sut.close('approved', 'تغییر سایز', context(settled), ending);

    sut.reopen('closed', 'ادامه سفارش', context(), false);

    expect(sut.settlementFlags(100n * M)).toEqual([]);
    expect(sut.activeObligationsTotal()).toBe(100n * M);
  });

  it('still refuses to step a paid pro-forma back', () => {
    const sut = approved();
    const settled = settledBy(paid(prepaymentOf(sut), 20n * M));

    expect(() => sut.stepBack('approved', 'اشتباه', context(settled))).toThrow(
      ObligationSettled,
    );
  });

  it.each<[EndingBlocker, new (...args: never[]) => Error]>([
    ['converted-invoices', ProformaHasConvertedInvoices],
    ['unconverted-invoice', ProformaHasUnconvertedInvoices],
    ['other-account', ProformaSettledFromAnotherAccount],
    ['bounced-cheque', ProformaChequeBounced],
    ['no-detail-code', ProformaWithoutDetailCode],
  ])(
    'refuses an ending blocked by %s, after its reason',
    (blocker, refusal) => {
      const sut = approved();
      const blocked = blockedEnding(blocker);

      for (const move of ['voidProforma', 'close'] as const) {
        expect(() => sut[move]('approved', 'دلیل', context(), blocked)).toThrow(
          refusal,
        );
        expect(() => sut[move]('approved', ' ', context(), blocked)).toThrow(
          ReasonRequired,
        );
        expect(() => sut[move]('awaiting', ' ', context(), blocked)).toThrow(
          ProformaStatusChanged,
        );
      }
      expect(sut.version()).toBe(3);
      expect(sut.releaseEvents()).toEqual([]);
    },
  );

  it.each([
    ['voidProforma', ProformaVoided],
    ['close', ProformaClosed],
  ] as const)(
    'names, on a %s by replacement, the pro-forma that replaced it',
    (move, Event) => {
      const sut = approved();
      const replacement = { reference: 'ref-2', number: '1405100501' };

      sut[move](
        'approved',
        'تغییر سایز کابل',
        context(),
        NOTHING_FREED,
        replacement,
      );

      expect(sut.moves().at(-1)).toMatchObject({ linkedReference: 'ref-2' });
      const [event] = sut.releaseEvents();
      expect(event).toBeInstanceOf(Event);
      expect(event).toMatchObject({ linkedProforma: replacement });
    },
  );
});

function closed(): ProformaStatus {
  const record = approved();
  record.close('approved', 'دلیل', context(), NOTHING_FREED);
  return record;
}

describe('ProformaStatus replaced', () => {
  it('is not reopened, after the move check and before the reason', () => {
    const sut = closed();

    expect(() => sut.reopen('closed', null, context(), true)).toThrow(
      ProformaReplaced,
    );
    expect(() => approved().reopen('approved', null, context(), true)).toThrow(
      ProformaMoveNotAllowed,
    );
    expect(sut.status()).toBe('closed');
  });

  it('is not offered a reopen', () => {
    const none = { void: null, close: null };

    expect(
      closed().allowedMoves(SettledObligations.none(), none, true),
    ).toEqual([]);
    expect(
      closed().allowedMoves(SettledObligations.none(), none, false),
    ).toEqual(['reopen']);
  });
});

describe('ProformaStatus.allowedMoves', () => {
  it('offers a paid pro-forma’s void and close, not its step back', () => {
    const sut = approved();
    const settled = settledBy(paid(prepaymentOf(sut), 20n * M));

    expect(
      sut.allowedMoves(
        settled,
        {
          void: sut.endingBy('void', facts({ settled })),
          close: sut.endingBy('close', facts({ settled })),
        },
        false,
      ),
    ).toEqual(['void', 'close']);
  });

  it('leaves out a move whose ending is blocked', () => {
    expect(
      approved().allowedMoves(
        SettledObligations.none(),
        { void: blockedEnding('unconverted-invoice'), close: NOTHING_FREED },
        false,
      ),
    ).toEqual(['step-back', 'close']);
  });
});
