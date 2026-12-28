import {
  allocatedToSales,
  deposit,
} from '../application/support/account-fixtures';
import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
  CustomerAccountState,
} from './customer-account.aggregate';
import { OpeningObligationUndone } from './events/opening-obligation-undone.event';
import { OpeningObligationsRecorded } from './events/opening-obligations-recorded.event';
import { CustomerAccountChanged } from './exceptions/customer-account-changed.exception';
import { ObligationAmountExceeded } from './exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFirm } from './exceptions/obligation-not-firm.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { OpeningObligationAlreadyUndone } from './exceptions/opening-obligation-already-undone.exception';
import { OpeningObligationAmountZero } from './exceptions/opening-obligation-amount-zero.exception';
import { OpeningObligationNotFound } from './exceptions/opening-obligation-not-found.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { isSalesAction } from './value/account-entry';
import { CalendarDate } from './value/calendar-date.vo';
import { SettlementRow } from './value/settlement-target';

const CODE = '02/1/002';
const NOW = new Date('2026-12-28T06:30:00.000Z');
// 1405/10/15 and 1405/11/15.
const DEY = CalendarDate.fromString('2027-01-05');
const BAHMAN = CalendarDate.fromString('2027-02-04');
const RECEIPT = deposit('520', 20_000_000n);
const context: AccountWriteContext = {
  by: { userId: 'user-1', name: 'یاشار' },
  at: NOW,
  customerName: 'الکتریک پارس',
};
const describer: AccountDescriber = {
  receipt: (reference) => ({ reference, label: reference, description: null }),
  obligation: ({ source }) => ({
    source,
    documentNumber: null,
    title: 'تعهد اولیه',
  }),
};

/** 4,000,000 and 6,000,000 recorded (version 1), events released. */
function withTwo(): CustomerAccount {
  const account = CustomerAccount.opened(CODE);
  account.recordOpeningObligations(
    0,
    [
      { amount: 4_000_000n, dueDate: DEY },
      { amount: 6_000_000n, dueDate: BAHMAN },
    ],
    'مانده از دفاتر قبلی',
    context,
  );
  account.releaseEvents();
  return account;
}

function firstId(account: CustomerAccount): string {
  return account.openingObligations()[0].id;
}

/** A row naming the opening obligation, as a write resolves it. */
function row(
  account: CustomerAccount,
  obligationId: string,
  amount: bigint,
): SettlementRow {
  const obligation = account.openingTarget(obligationId);
  return {
    target:
      obligation === null
        ? {
            found: 'no-obligation',
            source: { document: 'opening', reference: CODE },
            obligationId,
          }
        : { found: 'obligation', obligation },
    amount,
  };
}

/** Version 3: 20,000,000 to sales, 1,000,000 of it on the first opening obligation. */
function withASettledOne(): CustomerAccount {
  const account = allocatedToSales(withTwo(), RECEIPT.reference);
  account.allocate(
    2,
    RECEIPT.reference,
    RECEIPT,
    [row(account, firstId(account), 1_000_000n)],
    context,
  );
  account.releaseEvents();
  return account;
}

function undoTheSettlement(account: CustomerAccount): void {
  account.undoSettlement(
    account.version(),
    'allocation',
    account.activeSettlements()[0].id,
    'اشتباه',
    context,
    describer,
  );
}

/** What `account` holds, as a store would give it back. */
function stateOf(account: CustomerAccount): CustomerAccountState {
  return {
    detailCode: account.detailCode(),
    openingCredit: account.openingCredit(),
    version: account.version(),
    settlements: account.settlements(),
    triageDecisions: account.triageDecisions(),
    chequeWaits: account.chequeWaits(),
    openingObligations: account.openingObligations(),
    entries: account.entries(),
  };
}

describe('recording opening obligations', () => {
  it('records each row as an active firm opening obligation in one version', () => {
    const sut = CustomerAccount.opened(CODE);

    sut.recordOpeningObligations(
      0,
      [
        { amount: 4_000_000n, dueDate: DEY },
        { amount: 6_000_000n, dueDate: BAHMAN },
      ],
      ' مانده از دفاتر قبلی ',
      context,
    );

    const made = sut.activeOpeningObligations();
    expect(made.map((each) => [each.amount, each.dueDate, each.undo])).toEqual([
      [4_000_000n, DEY, null],
      [6_000_000n, BAHMAN, null],
    ]);
    expect(made[0].recorded).toEqual({
      by: context.by,
      at: NOW,
      reason: 'مانده از دفاتر قبلی',
      version: 1,
    });
    expect(sut.openingTarget(made[0].id)).toMatchObject({
      kind: 'firm',
      active: true,
      title: 'تعهد اولیه',
      documentNumber: null,
      customerDetailCode: CODE,
      source: { document: 'opening', reference: CODE },
    });
    expect(sut.version()).toBe(1);
    expect(
      sut.entries().map((each) => [each.action, each.amount, each.obligation]),
    ).toEqual(
      made.map((each) => [
        'record-opening-obligation',
        each.amount,
        {
          source: { document: 'opening', reference: CODE },
          obligationId: each.id,
        },
      ]),
    );
    expect(sut.releaseEvents()).toEqual([
      new OpeningObligationsRecorded(
        CODE,
        'الکتریک پارس',
        'مانده از دفاتر قبلی',
        [
          { id: made[0].id, amount: '4000000', dueDate: '2027-01-05' },
          { id: made[1].id, amount: '6000000', dueDate: '2027-02-04' },
        ],
      ),
    ]);
  });

  it('refuses a stale version first', () => {
    const sut = CustomerAccount.opened(CODE);

    const record = () =>
      sut.recordOpeningObligations(
        1,
        [{ amount: 0n, dueDate: DEY }],
        ' ',
        context,
      );

    expect(record).toThrow(CustomerAccountChanged);
  });

  it('refuses a missing reason before the amounts', () => {
    const sut = CustomerAccount.opened(CODE);

    const record = () =>
      sut.recordOpeningObligations(
        0,
        [{ amount: 0n, dueDate: DEY }],
        ' ',
        context,
      );

    expect(record).toThrow(ReasonRequired);
  });

  it('refuses the whole write when any amount is 0', () => {
    const sut = CustomerAccount.opened(CODE);

    const record = () =>
      sut.recordOpeningObligations(
        0,
        [
          { amount: 5_000_000n, dueDate: DEY },
          { amount: 0n, dueDate: BAHMAN },
        ],
        'مانده',
        context,
      );

    expect(record).toThrow(OpeningObligationAmountZero);
    expect(sut.openingObligations()).toEqual([]);
    expect(sut.entries()).toEqual([]);
    expect(sut.version()).toBe(0);
  });

  it('makes the account known to sales, and stays so once undone', () => {
    const sut = withTwo();

    const before = sut.hasSalesWrites();
    sut.undoOpeningObligation(1, firstId(sut), 'اشتباه', context);
    const after = sut.hasSalesWrites();

    expect([before, after]).toEqual([true, true]);
    expect(sut.entries().every((each) => isSalesAction(each.action))).toBe(
      true,
    );
  });
});

describe('settling an opening obligation', () => {
  it('allocates a receipt to it', () => {
    const sut = withASettledOne();

    expect(
      sut.settledOn({
        source: { document: 'opening', reference: CODE },
        obligationId: firstId(sut),
      }),
    ).toBe(1_000_000n);
  });

  it('spends credit on it', () => {
    const sut = withTwo();
    sut.setOpeningCredit(1, 5_000_000n, 'مانده', context);

    sut.spendCredit(2, [row(sut, firstId(sut), 4_000_000n)], context);

    expect(sut.creditBalance()).toBe(1_000_000n);
    expect(
      sut.openingTarget(firstId(sut))!.settled.settledOn(firstId(sut)),
    ).toBe(4_000_000n);
  });

  it('refuses more than it still owes across two rows', () => {
    const sut = allocatedToSales(withTwo(), RECEIPT.reference);

    const allocate = () =>
      sut.allocate(
        2,
        RECEIPT.reference,
        RECEIPT,
        [
          row(sut, firstId(sut), 3_000_000n),
          row(sut, firstId(sut), 2_000_000n),
        ],
        context,
      );

    expect(allocate).toThrow(ObligationAmountExceeded);
  });

  it('refuses one the account does not hold', () => {
    const sut = allocatedToSales(withTwo(), RECEIPT.reference);

    const allocate = () =>
      sut.allocate(
        2,
        RECEIPT.reference,
        RECEIPT,
        [row(sut, 'another', 1n)],
        context,
      );

    expect(allocate).toThrow(OpeningObligationNotFound);
  });

  it('refuses one that was undone', () => {
    const sut = withTwo();
    sut.undoOpeningObligation(1, firstId(sut), 'اشتباه', context);
    sut.setOpeningCredit(2, 5_000_000n, 'مانده', context);

    const spend = () =>
      sut.spendCredit(3, [row(sut, firstId(sut), 1n)], context);

    expect(spend).toThrow(ObligationNotFirm);
  });
});

describe('undoing an opening obligation', () => {
  it('keeps it, inactive, with its entry and event', () => {
    const sut = withTwo();

    sut.undoOpeningObligation(1, firstId(sut), 'اشتباه ثبت شد', context);

    expect(sut.openingObligations().map((each) => each.active)).toEqual([
      false,
      true,
    ]);
    expect(sut.activeOpeningObligations()).toHaveLength(1);
    expect(sut.openingObligations()[0].undo).toEqual({
      by: context.by,
      at: NOW,
      reason: 'اشتباه ثبت شد',
      version: 2,
    });
    expect(sut.entries().at(-1)).toMatchObject({
      action: 'undo-opening-obligation',
      amount: 4_000_000n,
      reason: 'اشتباه ثبت شد',
      version: 2,
    });
    expect(sut.releaseEvents()).toEqual([
      new OpeningObligationUndone(CODE, 'الکتریک پارس', 'اشتباه ثبت شد', {
        id: firstId(sut),
        amount: '4000000',
        dueDate: '2027-01-05',
      }),
    ]);
  });

  it('refuses a stale version first', () => {
    const sut = withTwo();

    const undo = () => sut.undoOpeningObligation(0, 'another', ' ', context);

    expect(undo).toThrow(CustomerAccountChanged);
  });

  it('refuses one the account does not hold before the reason', () => {
    const sut = withTwo();

    const undo = () => sut.undoOpeningObligation(1, 'another', ' ', context);

    expect(undo).toThrow(OpeningObligationNotFound);
  });

  it('refuses undoing twice', () => {
    const sut = withTwo();
    sut.undoOpeningObligation(1, firstId(sut), 'اشتباه', context);

    const undo = () => sut.undoOpeningObligation(2, firstId(sut), ' ', context);

    expect(undo).toThrow(OpeningObligationAlreadyUndone);
  });

  it('refuses undo without a reason', () => {
    const sut = withASettledOne();

    const undo = () => sut.undoOpeningObligation(3, firstId(sut), ' ', context);

    expect(undo).toThrow(ReasonRequired);
  });

  it('refuses undo while settled', () => {
    const sut = withASettledOne();

    const undo = () =>
      sut.undoOpeningObligation(3, firstId(sut), 'اشتباه', context);

    expect(undo).toThrow(ObligationSettled);
    expect(sut.activeOpeningObligations()).toHaveLength(2);
  });

  it('allows undo once its settlement is undone', () => {
    const sut = withASettledOne();
    undoTheSettlement(sut);

    sut.undoOpeningObligation(4, firstId(sut), 'اشتباه', context);

    expect(sut.activeOpeningObligations()).toHaveLength(1);
  });
});

describe('a stored account with opening obligations', () => {
  it('reads back what every write leaves', () => {
    const state = stateOf(withASettledOne());

    const sut = CustomerAccount.fromPersistence(state);

    expect(sut.activeOpeningObligations()).toHaveLength(2);
  });

  it.each([0n, -1n])('is refused with an amount of %s', (amount) => {
    const state = stateOf(withTwo());

    const load = () =>
      CustomerAccount.fromPersistence({
        ...state,
        openingObligations: state.openingObligations!.map((each) => ({
          ...each,
          amount,
        })),
      });

    expect(load).toThrow(/not above 0/);
  });

  it('is refused when a settlement or entry names one it does not hold', () => {
    const state = stateOf(withASettledOne());

    const load = () =>
      CustomerAccount.fromPersistence({ ...state, openingObligations: [] });

    expect(load).toThrow(/does not hold/);
  });

  it('is refused when more is settled than one amounts to', () => {
    const state = stateOf(withASettledOne());

    const load = () =>
      CustomerAccount.fromPersistence({
        ...state,
        openingObligations: state.openingObligations!.map((each) => ({
          ...each,
          amount: 999_999n,
        })),
      });

    expect(load).toThrow(/beyond its amount/);
  });

  it('is refused when one is undone while settled', () => {
    const state = stateOf(withASettledOne());

    const load = () =>
      CustomerAccount.fromPersistence({
        ...state,
        openingObligations: state.openingObligations!.map((each) => ({
          ...each,
          undo: each.recorded,
        })),
      });

    expect(load).toThrow(/undone while settled/);
  });
});
