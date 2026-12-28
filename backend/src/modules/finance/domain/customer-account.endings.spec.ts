import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
} from './customer-account.aggregate';
import { ProformaMoneyFreed } from './events/proforma-money-freed.event';
import { ReleaseUndone } from './events/release-undone.event';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { UNDOABLE_SETTLEMENT_KINDS } from './value/account-settlement';
import { CalendarDate } from './value/calendar-date.vo';
import {
  blockedEnding,
  endingOf,
  PrepaymentRelease,
  ProformaEnding,
} from './value/proforma-ending';
import { Receipt } from './value/receipt';
import {
  ActiveSettlement,
  SettledObligations,
} from './value/settled-obligations';

// Area 7b (design §5.1–§5.3): what voiding or closing a pro-forma does to
// its customer's account, on 1405090801's 30,000,000 prepayment.
const M = 1_000_000n;
const CODE = '02/1/002';
const REFERENCE = 'ref-1';
const RECEIPT = 'rcp-520-1';
const PREPAYMENT = {
  source: { document: 'proforma' as const, reference: REFERENCE },
  obligationId: 'ob-prepayment',
};
const ELSEWHERE = {
  source: { document: 'proforma' as const, reference: 'ref-2' },
  obligationId: 'ob-other',
};

function context(day = 21): AccountWriteContext {
  return {
    by: { userId: 'user-8', name: 'کریمی' },
    at: new Date(Date.UTC(2026, 11, day, 6, 30)),
    customerName: 'الکتریک پارس',
  };
}

const NUMBER = '1405090801';
const DESCRIBER: AccountDescriber = {
  receipt: (reference) => ({ reference, label: reference, description: null }),
  obligation: ({ source }) => ({
    source,
    documentNumber: NUMBER,
    title: 'پیش‌پرداخت',
  }),
};

function receipt(amount = 30n * M): Receipt {
  return {
    reference: RECEIPT,
    kind: 'cash',
    customer: { detailCode: CODE, name: 'الکتریک پارس' },
    date: CalendarDate.fromString('2026-12-15'),
    voucherNumber: '520',
    lineInVoucher: null,
    description: null,
    cheque: null,
    amount,
    chequeMismatch: false,
  };
}

/** What `account` has settled now, as the lock's read returns it. */
function settledBy(account: CustomerAccount): SettledObligations {
  return SettledObligations.underLock(
    account.activeSettlements().flatMap((settlement): ActiveSettlement[] =>
      settlement.obligation === null
        ? []
        : [
            {
              id: settlement.id,
              kind: settlement.kind as ActiveSettlement['kind'],
              accountDetailCode: CODE,
              source: settlement.obligation.source,
              obligationId: settlement.obligation.obligationId,
              amount: settlement.amount,
              receiptReference: settlement.receiptReference,
              awaitedBounces: [],
              returnDecisionId: null,
              at: settlement.at,
            },
          ],
    ),
  );
}

function rowOn(
  account: CustomerAccount,
  target: typeof PREPAYMENT,
  amount: bigint,
) {
  return {
    target: {
      found: 'obligation' as const,
      obligation: {
        ...target,
        documentNumber: '1405090801',
        title: 'پیش‌پرداخت',
        kind: 'firm' as const,
        active: true,
        amount: 30n * M,
        customerDetailCode: CODE,
        settled: settledBy(account),
      },
    },
    amount,
  };
}

function allocate(
  account: CustomerAccount,
  amount: bigint,
  target = PREPAYMENT,
): void {
  if (account.receiptStateOf(RECEIPT) !== 'to-sales') {
    account.allocateToSales(
      account.version(),
      RECEIPT,
      receipt(),
      null,
      context(1),
    );
  }
  account.allocate(
    account.version(),
    RECEIPT,
    receipt(),
    [rowOn(account, target, amount)],
    context(1),
  );
  account.releaseEvents();
}

function spend(account: CustomerAccount, amount: bigint, day = 2): void {
  account.spendCredit(
    account.version(),
    [rowOn(account, PREPAYMENT, amount)],
    context(day),
  );
  account.releaseEvents();
}

/** The customer's account, `openingCredit` to spend. */
function anAccount(openingCredit = 0n): CustomerAccount {
  const account = CustomerAccount.opened(CODE);
  if (openingCredit > 0n) {
    account.setOpeningCredit(0, openingCredit, 'مانده قبلی', context(1));
    account.releaseEvents();
  }
  return account;
}

function ending(
  account: CustomerAccount,
  row: Omit<PrepaymentRelease, 'obligationId'>,
): ProformaEnding {
  return endingOf(
    [{ obligationId: PREPAYMENT.obligationId, ...row }],
    settledBy(account),
  );
}

function free(
  account: CustomerAccount,
  row: Omit<PrepaymentRelease, 'obligationId'>,
): void {
  account.freeProforma(
    REFERENCE,
    ending(account, row),
    'تغییر سایز کابل',
    context(),
    NUMBER,
  );
}

/** Its active settlements, as [kind, receipt, obligation, amount]. */
function active(account: CustomerAccount) {
  return account
    .activeSettlements()
    .map(({ kind, receiptReference, obligation, amount }) => [
      kind,
      receiptReference,
      obligation?.obligationId ?? null,
      amount,
    ]);
}

/** The history entries of its last write, as [action, amount]. */
function lastWrite(account: CustomerAccount) {
  return account
    .entries()
    .filter((entry) => entry.version === account.version())
    .map(({ action, amount }) => [action, amount]);
}

function paidByReceiptAndCredit(): CustomerAccount {
  const account = anAccount(5n * M);
  allocate(account, 20n * M);
  spend(account, 5n * M);
  return account;
}

describe('CustomerAccount.freeProforma', () => {
  it('gives back everything that paid a voided pro-forma, the receipt’s part as credit from it', () => {
    const sut = paidByReceiptAndCredit();
    const [balance, version] = [sut.creditBalance(), sut.version()];

    free(sut, { released: 0n, freed: 25n * M });

    expect(active(sut)).toEqual([['credit-move', RECEIPT, null, 20n * M]]);
    expect(sut.creditBalance()).toBe(balance + 25n * M);
    expect(sut.version()).toBe(version + 1);
    expect(sut.receiptAmounts(RECEIPT, 30n * M, false)).toEqual({
      allocated: 0n,
      toCredit: 20n * M,
      unallocated: 10n * M,
    });
  });

  it('records one event, naming the pro-forma and only the amounts there are', () => {
    const sut = paidByReceiptAndCredit();

    free(sut, { released: 0n, freed: 25n * M });

    expect(sut.releaseEvents()).toEqual([
      new ProformaMoneyFreed(
        CODE,
        'الکتریک پارس',
        'تغییر سایز کابل',
        { reference: REFERENCE, number: '1405090801' },
        '25000000',
        null,
      ),
    ]);
  });

  it('writes the freeing in the history, then every settlement undone or made', () => {
    const sut = paidByReceiptAndCredit();

    free(sut, { released: 0n, freed: 25n * M });

    expect(lastWrite(sut)).toEqual([
      ['free-proforma', 25n * M],
      ['undo-credit-spend', 5n * M],
      ['undo-allocation', 20n * M],
      ['move-to-credit', 20n * M],
    ]);
    const [first, ...others] = sut
      .entries()
      .filter((entry) => entry.version === sut.version());
    expect(first).toMatchObject({
      proformaReference: REFERENCE,
      reason: 'تغییر سایز کابل',
      obligation: null,
      settlementId: null,
    });
    expect(others.every((entry) => entry.settlementId !== null)).toBe(true);
  });

  it('keeps on a closed pro-forma what its invoices used, and releases the rest', () => {
    const sut = anAccount();
    allocate(sut, 20n * M);

    free(sut, { released: 24n * M, freed: 14n * M });

    expect(active(sut)).toEqual([
      ['allocation', RECEIPT, PREPAYMENT.obligationId, 6n * M],
      ['credit-move', RECEIPT, null, 14n * M],
      ['release', null, PREPAYMENT.obligationId, 24n * M],
    ]);
    expect(sut.settledOn(PREPAYMENT)).toBe(30n * M);
    expect(sut.creditBalance()).toBe(14n * M);
    expect(sut.receiptAmounts(RECEIPT, 30n * M, false)).toEqual({
      allocated: 6n * M,
      toCredit: 14n * M,
      unallocated: 10n * M,
    });
    expect(lastWrite(sut)).toEqual([
      ['free-proforma', 14n * M],
      ['undo-allocation', 20n * M],
      ['allocate', 6n * M],
      ['move-to-credit', 14n * M],
      ['free-proforma', 24n * M],
    ]);
  });

  it('spends again what stays of a credit spend it frees in part', () => {
    const sut = anAccount(20n * M);
    spend(sut, 20n * M);

    free(sut, { released: 24n * M, freed: 14n * M });

    expect(active(sut)).toEqual([
      ['credit-spend', null, PREPAYMENT.obligationId, 6n * M],
      ['release', null, PREPAYMENT.obligationId, 24n * M],
    ]);
    expect(sut.creditBalance()).toBe(14n * M);
  });

  it('releases an unpaid prepayment without touching the credit', () => {
    const sut = anAccount();

    free(sut, { released: 24n * M, freed: 0n });

    expect(sut.creditBalance()).toBe(0n);
    expect(sut.settledOn(PREPAYMENT)).toBe(24n * M);
    expect(sut.releaseEvents()).toEqual([
      new ProformaMoneyFreed(
        CODE,
        'الکتریک پارس',
        'تغییر سایز کابل',
        { reference: REFERENCE, number: '1405090801' },
        null,
        '24000000',
      ),
    ]);
  });

  it('keeps what the same receipt pays on another pro-forma', () => {
    const sut = anAccount();
    allocate(sut, 10n * M);
    allocate(sut, 8n * M, ELSEWHERE);

    free(sut, { released: 0n, freed: 10n * M });

    expect(active(sut)).toEqual([
      ['allocation', RECEIPT, ELSEWHERE.obligationId, 8n * M],
      ['credit-move', RECEIPT, null, 10n * M],
    ]);
  });

  it('refuses an ending freeing a settlement it does not hold as active, changing nothing', () => {
    const sut = anAccount();
    allocate(sut, 20n * M);
    const stale = ending(sut, { released: 0n, freed: 20n * M });
    sut.undoSettlement(
      sut.version(),
      'allocation',
      sut.activeSettlements()[0].id,
      'اشتباه',
      context(),
      DESCRIBER,
    );
    const version = sut.version();

    expect(() =>
      sut.freeProforma(REFERENCE, stale, 'دلیل', context(), NUMBER),
    ).toThrow(/is not an active payment of/);
    expect(sut.version()).toBe(version);
  });

  it.each([
    ['nothing to free or release', endingOf([], SettledObligations.none())],
    ['a blocked ending', blockedEnding('unconverted-invoice')],
  ])('is never called for %s', (_, given) => {
    expect(() =>
      anAccount().freeProforma(REFERENCE, given, 'دلیل', context(), NUMBER),
    ).toThrow(/nothing to free/);
  });
});

function closed(): CustomerAccount {
  const account = anAccount();
  allocate(account, 20n * M);
  free(account, { released: 24n * M, freed: 14n * M });
  account.releaseEvents();
  return account;
}

function undo(account: CustomerAccount, reference = REFERENCE): boolean {
  return account.undoReleases(reference, 'ادامه سفارش', context(22), NUMBER);
}

describe('CustomerAccount.undoReleases', () => {
  it('makes the released part owed again, the credit staying where it is', () => {
    const sut = closed();
    const version = sut.version();

    expect(undo(sut)).toBe(true);

    expect(sut.settledOn(PREPAYMENT)).toBe(6n * M);
    expect(sut.creditBalance()).toBe(14n * M);
    expect(sut.version()).toBe(version + 1);
    expect(lastWrite(sut)).toEqual([['undo-release', 24n * M]]);
    expect(sut.releaseEvents()).toEqual([
      new ReleaseUndone(
        CODE,
        'الکتریک پارس',
        'ادامه سفارش',
        { reference: REFERENCE, number: '1405090801' },
        '24000000',
      ),
    ]);
  });

  it('undoes only that pro-forma’s, writing nothing when it has none', () => {
    const sut = closed();
    const version = sut.version();

    expect(undo(sut, 'ref-2')).toBe(false);

    expect(sut.version()).toBe(version);
    expect(sut.releaseEvents()).toEqual([]);
    expect(sut.settledOn(PREPAYMENT)).toBe(30n * M);
  });

  it('lets a second close release again, giving no credit twice', () => {
    const sut = anAccount();
    free(sut, { released: 24n * M, freed: 0n });
    undo(sut);

    free(sut, { released: 24n * M, freed: 0n });

    expect(active(sut)).toEqual([
      ['release', null, PREPAYMENT.obligationId, 24n * M],
    ]);
    expect(sut.creditBalance()).toBe(0n);
  });

  it('frees, at a second close, only what still pays the prepayment', () => {
    const sut = closed();
    undo(sut);
    spend(sut, 10n * M, 23);

    // 30M owed, 16M paid: 14M unpaid and 10M of the paid part go.
    free(sut, { released: 24n * M, freed: 10n * M });

    expect(sut.creditBalance()).toBe(14n * M);
    expect(sut.settledOn(PREPAYMENT)).toBe(30n * M);
    expect(sut.receiptAmounts(RECEIPT, 30n * M, false)).toEqual({
      allocated: 6n * M,
      toCredit: 14n * M,
      unallocated: 10n * M,
    });
  });

  it('is the only way to undo a release', () => {
    const sut = closed();
    const release = sut
      .activeSettlements()
      .find((settlement) => settlement.kind === 'release')!;

    for (const kind of UNDOABLE_SETTLEMENT_KINDS) {
      expect(() =>
        sut.undoSettlement(
          sut.version(),
          kind,
          release.id,
          'دلیل',
          context(),
          DESCRIBER,
        ),
      ).toThrow(SettlementNotFound);
    }
  });
});
