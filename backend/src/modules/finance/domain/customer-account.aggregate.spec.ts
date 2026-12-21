import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
} from './customer-account.aggregate';
import { AllocationUndone } from './events/allocation-undone.event';
import { CreditMoveUndone } from './events/credit-move-undone.event';
import { CreditSpendUndone } from './events/credit-spend-undone.event';
import { CreditSpent } from './events/credit-spent.event';
import { MovedToCredit } from './events/moved-to-credit.event';
import { OpeningCreditSet } from './events/opening-credit-set.event';
import { ReceiptAllocated } from './events/receipt-allocated.event';
import { ReceiptBroughtBack } from './events/receipt-brought-back.event';
import { ReceiptSetAside } from './events/receipt-set-aside.event';
import { CreditAlreadySpent } from './exceptions/credit-already-spent.exception';
import { CreditBalanceExceeded } from './exceptions/credit-balance-exceeded.exception';
import { CreditBalanceNegative } from './exceptions/credit-balance-negative.exception';
import { CustomerAccountChanged } from './exceptions/customer-account-changed.exception';
import { ObligationAmountExceeded } from './exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFirm } from './exceptions/obligation-not-firm.exception';
import { ObligationNotFound } from './exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from './exceptions/obligation-of-another-customer.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { ReceiptAlreadySetAside } from './exceptions/receipt-already-set-aside.exception';
import { ReceiptAmountExceeded } from './exceptions/receipt-amount-exceeded.exception';
import { ReceiptHasSettlements } from './exceptions/receipt-has-settlements.exception';
import { ReceiptIsSetAside } from './exceptions/receipt-is-set-aside.exception';
import { ReceiptNotFound } from './exceptions/receipt-not-found.exception';
import { ReceiptNotSetAside } from './exceptions/receipt-not-set-aside.exception';
import { SettlementAlreadyUndone } from './exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from './exceptions/settlement-amount-zero.exception';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { SettlementProformaNotFound } from './exceptions/settlement-proforma-not-found.exception';
import { CalendarDate } from './value/calendar-date.vo';
import { Receipt } from './value/receipt';
import { SettledObligations } from './value/settled-obligations';
import {
  SettleableObligation,
  SettlementRow,
  SettlementTarget,
} from './value/settlement-target';

const CODE = '02/5/620';
const NOW = new Date('2026-12-21T06:30:00.000Z');
const LATER = new Date('2026-12-21T07:30:00.000Z');

function context(at = NOW): AccountWriteContext {
  return {
    by: { userId: 'user-8', name: 'کریمی' },
    at,
    customerName: 'مهندس پور جعفری',
  };
}

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    reference: 'rcp-520-1',
    kind: 'cash',
    customer: { detailCode: CODE, name: 'مهندس پور جعفری' },
    date: CalendarDate.fromString('2026-12-15'),
    voucherNumber: '520',
    lineInVoucher: null,
    description: 'واریز به ملی 6007',
    cheque: null,
    amount: 30_000_000n,
    chequeMismatch: false,
    ...overrides,
  };
}

function obligation(
  overrides: Partial<SettleableObligation> = {},
): SettleableObligation {
  return {
    proformaReference: 'ref-1',
    proformaNumber: '1405090801',
    obligationId: 'ob-prepayment',
    title: 'پیش‌پرداخت',
    kind: 'firm',
    active: true,
    amount: 20_000_000n,
    customerDetailCode: CODE,
    settled: SettledObligations.none(),
    ...overrides,
  };
}

function row(
  amount: bigint,
  overrides: Partial<SettleableObligation> = {},
): SettlementRow {
  return {
    target: { found: 'obligation', obligation: obligation(overrides) },
    amount,
  };
}

function rowFor(target: SettlementTarget, amount: bigint): SettlementRow {
  return { target, amount };
}

const INSTALMENT = {
  obligationId: 'ob-instalment',
  title: 'قسط 1 فاکتور 10347',
  amount: 70_000_000n,
};

const DESCRIBER: AccountDescriber = {
  receipt: (reference) => ({
    reference,
    label: `دریافت ${reference}`,
    description: null,
  }),
  obligation: ({ proformaReference }) => ({
    proformaReference,
    proformaNumber: '1405090801',
    title: 'پیش‌پرداخت',
  }),
};

/** An account with 13,000,000 of receipt 520 allocated to the prepayment (version 1), events released. */
function allocated(): { account: CustomerAccount; allocation: string } {
  const account = CustomerAccount.opened(CODE);
  account.allocate(0, 'rcp-520-1', receipt(), [row(13_000_000n)], context());
  account.releaseEvents();
  return { account, allocation: account.activeSettlements()[0].id };
}

const OTHER_CODE = '02/1/002';

/** What the accounts settled of the prepayment, read under the customer lock: `amount` from the account of `detailCode`. */
function settledFrom(detailCode: string, amount: bigint): SettledObligations {
  return SettledObligations.underCustomerLock([
    {
      id: `settled-by-${detailCode}`,
      kind: 'allocation',
      accountDetailCode: detailCode,
      proformaReference: 'ref-1',
      obligationId: 'ob-prepayment',
      amount,
      receiptReference: 'rcp-9-1',
      at: NOW,
    },
  ]);
}

/** What `account` settled itself, as the lock's read of the settlements returns it. */
function settledBy(account: CustomerAccount): SettledObligations {
  return SettledObligations.underCustomerLock(
    account
      .activeSettlements()
      .filter((settlement) => settlement.obligation !== null)
      .map((settlement) => ({
        id: settlement.id,
        kind: settlement.kind as 'allocation' | 'credit-spend',
        accountDetailCode: account.detailCode(),
        proformaReference: settlement.obligation!.proformaReference,
        obligationId: settlement.obligation!.obligationId,
        amount: settlement.amount,
        receiptReference: settlement.receiptReference,
        at: settlement.at,
      })),
  );
}

/** An account with 12,000,000 of receipt 520 moved to credit (version 1), events released. */
function withCredit(): { account: CustomerAccount; move: string } {
  const account = CustomerAccount.opened(CODE);
  account.moveToCredit(0, 'rcp-520-1', receipt(), 12_000_000n, context());
  account.releaseEvents();
  return { account, move: account.activeSettlements()[0].id };
}

describe('CustomerAccount', () => {
  describe('opened', () => {
    it('starts at version 0, with no opening credit and nothing settled', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(sut.detailCode()).toBe(CODE);
      expect(sut.version()).toBe(0);
      expect(sut.openingCredit()).toBe(0n);
      expect(sut.creditBalance()).toBe(0n);
      expect(sut.settlements()).toEqual([]);
      expect(sut.entries()).toEqual([]);
    });
  });

  describe('allocate', () => {
    it('allocates one receipt across two obligations as one write, a history entry per row', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.allocate(
        0,
        'rcp-520-1',
        receipt(),
        [row(13_000_000n), row(17_000_000n, INSTALMENT)],
        context(),
      );

      expect(sut.version()).toBe(1);
      expect(sut.receiptAmounts('rcp-520-1', 30_000_000n)).toEqual({
        allocated: 30_000_000n,
        toCredit: 0n,
        unallocated: 0n,
      });
      expect(
        sut.settledOn({
          proformaReference: 'ref-1',
          obligationId: 'ob-prepayment',
        }),
      ).toBe(13_000_000n);
      expect(
        sut.activeSettlements().map((settlement) => ({
          kind: settlement.kind,
          receipt: settlement.receiptReference,
          obligation: settlement.obligation?.obligationId,
          amount: settlement.amount,
          version: settlement.version,
        })),
      ).toEqual([
        {
          kind: 'allocation',
          receipt: 'rcp-520-1',
          obligation: 'ob-prepayment',
          amount: 13_000_000n,
          version: 1,
        },
        {
          kind: 'allocation',
          receipt: 'rcp-520-1',
          obligation: 'ob-instalment',
          amount: 17_000_000n,
          version: 1,
        },
      ]);
      expect(
        sut
          .entries()
          .map((entry) => [entry.action, entry.version, entry.amount]),
      ).toEqual([
        ['allocate', 1, 13_000_000n],
        ['allocate', 1, 17_000_000n],
      ]);
    });

    it('records one event with the receipt and the rows as they stood', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.allocate(
        0,
        'rcp-520-1',
        receipt(),
        [row(13_000_000n), row(17_000_000n, INSTALMENT)],
        context(),
      );

      const events = sut.releaseEvents();
      expect(events).toHaveLength(1);
      const event = events[0] as ReceiptAllocated;
      expect(event).toBeInstanceOf(ReceiptAllocated);
      expect(event.detailCode).toBe(CODE);
      expect(event.customerName).toBe('مهندس پور جعفری');
      expect(event.reason).toBeNull();
      expect(event.receipt).toEqual({
        reference: 'rcp-520-1',
        label: 'دریافت سند 520',
        description: 'واریز به ملی 6007',
      });
      expect(event.allocations).toEqual([
        {
          proformaReference: 'ref-1',
          proformaNumber: '1405090801',
          title: 'پیش‌پرداخت',
          amount: '13000000',
        },
        {
          proformaReference: 'ref-1',
          proformaNumber: '1405090801',
          title: 'قسط 1 فاکتور 10347',
          amount: '17000000',
        },
      ]);
    });

    it('allocates two receipts to one obligation', () => {
      const { account } = allocated();

      account.allocate(
        1,
        'chq-512-594227',
        receipt({
          reference: 'chq-512-594227',
          kind: 'cheque',
          cheque: {
            number: '594227',
            bank: null,
            dueDate: CalendarDate.fromString('2026-10-18'),
          },
          description: null,
        }),
        [row(7_000_000n, { settled: settledBy(account) })],
        context(),
      );

      expect(
        account.settledOn({
          proformaReference: 'ref-1',
          obligationId: 'ob-prepayment',
        }),
      ).toBe(20_000_000n);
    });

    it('refuses a stale version first', () => {
      const { account } = allocated();

      expect(() =>
        account.allocate(0, 'rcp-999-1', null, [row(0n)], context()),
      ).toThrow(CustomerAccountChanged);
    });

    it('refuses a receipt not among the customer’s receipts in the sales data now', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(0, 'rcp-520-1', null, [row(1n)], context()),
      ).toThrow(ReceiptNotFound);
    });

    it('refuses a receipt of another customer as not found', () => {
      const sut = CustomerAccount.opened(CODE);
      const others = receipt({
        customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      });

      expect(() =>
        sut.allocate(0, 'rcp-520-1', others, [row(1n)], context()),
      ).toThrow(ReceiptNotFound);
    });

    it('refuses a receipt set aside, before the rows', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setAside(0, 'rcp-520-1', receipt(), 'تعدیل حساب مس', context());

      expect(() =>
        sut.allocate(
          1,
          'rcp-520-1',
          receipt(),
          [
            rowFor(
              {
                found: 'no-proforma',
                proformaReference: 'ref-9',
                obligationId: 'x',
              },
              1n,
            ),
          ],
          context(),
        ),
      ).toThrow(ReceiptIsSetAside);
    });

    it.each([
      [
        'a pro-forma not in the sales data now',
        rowFor(
          {
            found: 'no-proforma',
            proformaReference: 'ref-9',
            obligationId: 'x',
          },
          1n,
        ),
        SettlementProformaNotFound,
      ],
      [
        'an obligation its record lacks',
        rowFor(
          {
            found: 'no-obligation',
            proformaReference: 'ref-1',
            obligationId: 'x',
          },
          1n,
        ),
        ObligationNotFound,
      ],
      [
        'an obligation of another customer’s pro-forma',
        row(1n, { customerDetailCode: '02/1/002' }),
        ObligationOfAnotherCustomer,
      ],
      [
        'an obligation of a pro-forma with no detail code',
        row(1n, { customerDetailCode: null }),
        ObligationOfAnotherCustomer,
      ],
      ['a forecast', row(1n, { kind: 'forecast' }), ObligationNotFirm],
      [
        'a firm obligation taken out',
        row(1n, { active: false }),
        ObligationNotFirm,
      ],
      [
        'a pro-forma settled from another account',
        row(1n, { settled: settledFrom(OTHER_CODE, 1n) }),
        ProformaSettledFromAnotherAccount,
      ],
    ])('refuses a row naming %s', (_, refused, Refusal) => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(0, 'rcp-520-1', receipt(), [refused], context()),
      ).toThrow(Refusal);
    });

    it('checks each row whole before the next, and every row before the amounts', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(
          0,
          'rcp-520-1',
          receipt(),
          [
            row(0n, { kind: 'forecast' }),
            row(0n, { customerDetailCode: '02/1/002' }),
          ],
          context(),
        ),
      ).toThrow(ObligationNotFirm);
    });

    it.each([0n, -5n])(
      'refuses an amount of %s, before the receipt’s and the obligation’s amounts',
      (amount) => {
        const sut = CustomerAccount.opened(CODE);

        expect(() =>
          sut.allocate(
            0,
            'rcp-520-1',
            receipt(),
            [row(40_000_000n), row(amount)],
            context(),
          ),
        ).toThrow(SettlementAmountZero);
      },
    );

    it('refuses more than the receipt has unallocated, what is used counted (over-allocation)', () => {
      const { account } = allocated();

      expect(() =>
        account.allocate(
          1,
          'rcp-520-1',
          receipt(),
          [row(17_000_001n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses more than the receipt has unallocated across rows, before the obligation', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(
          0,
          'rcp-520-1',
          receipt(),
          [row(25_000_000n), row(6_000_000n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses more than the obligation still owes, its settlements counted (over-settling)', () => {
      const { account } = allocated();
      const second = receipt({
        reference: 'rcp-514-1',
        voucherNumber: '514',
        amount: 47_500_000n,
      });

      expect(() =>
        account.allocate(
          1,
          'rcp-514-1',
          second,
          [row(7_000_001n, { settled: settledBy(account) })],
          context(),
        ),
      ).toThrow(ObligationAmountExceeded);
    });

    it('refuses settlements of the obligation read without the customer lock', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(
          0,
          'rcp-520-1',
          receipt(),
          [row(1n, { settled: SettledObligations.of([]) })],
          context(),
        ),
      ).toThrow(/not read under the customer lock/);
    });

    it('refuses settlements of the obligation that lack its own — read from another state of it', () => {
      const { account } = allocated();
      const second = receipt({ reference: 'rcp-514-1', voucherNumber: '514' });

      expect(() =>
        account.allocate(1, 'rcp-514-1', second, [row(1n)], context()),
      ).toThrow(/lack/);
    });

    it('sums the rows on one obligation against what it still owes', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.allocate(
          0,
          'rcp-520-1',
          receipt(),
          [row(10_000_000n), row(10_000_001n)],
          context(),
        ),
      ).toThrow(ObligationAmountExceeded);
    });

    it('changes nothing and records nothing when refused', () => {
      const { account } = allocated();

      expect(() =>
        account.allocate(
          1,
          'rcp-520-1',
          receipt(),
          [row(40_000_000n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
      expect(account.version()).toBe(1);
      expect(account.activeSettlements()).toHaveLength(1);
      expect(account.releaseEvents()).toEqual([]);
    });
  });

  describe('moveToCredit', () => {
    it('moves part of a receipt to the customer’s credit', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.moveToCredit(0, 'rcp-520-1', receipt(), 12_000_000n, context());

      expect(sut.version()).toBe(1);
      expect(sut.creditBalance()).toBe(12_000_000n);
      expect(sut.receiptAmounts('rcp-520-1', 30_000_000n)).toEqual({
        allocated: 0n,
        toCredit: 12_000_000n,
        unallocated: 18_000_000n,
      });
      expect(sut.entries().map((entry) => entry.action)).toEqual([
        'move-to-credit',
      ]);
      const [event] = sut.releaseEvents() as MovedToCredit[];
      expect(event).toBeInstanceOf(MovedToCredit);
      expect(event.amount).toBe('12000000');
      expect(event.receipt.label).toBe('دریافت سند 520');
    });

    it('refuses more than the receipt has unallocated', () => {
      const { account } = allocated();

      expect(() =>
        account.moveToCredit(1, 'rcp-520-1', receipt(), 17_000_001n, context()),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses an amount not above 0 before what is left', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.moveToCredit(0, 'rcp-520-1', receipt(), 0n, context()),
      ).toThrow(SettlementAmountZero);
    });

    it('refuses a receipt set aside, a missing one and a stale version, in that order backwards', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());

      expect(() =>
        sut.moveToCredit(0, 'rcp-520-1', null, 0n, context()),
      ).toThrow(CustomerAccountChanged);
      expect(() =>
        sut.moveToCredit(1, 'rcp-520-1', null, 0n, context()),
      ).toThrow(ReceiptNotFound);
      expect(() =>
        sut.moveToCredit(1, 'rcp-520-1', receipt(), 0n, context()),
      ).toThrow(ReceiptIsSetAside);
    });
  });

  describe('spendCredit', () => {
    it('spends credit on obligations as one write', () => {
      const { account } = withCredit();

      account.spendCredit(
        1,
        [row(5_000_000n), row(7_000_000n, INSTALMENT)],
        context(),
      );

      expect(account.version()).toBe(2);
      expect(account.creditBalance()).toBe(0n);
      expect(
        account.settledOn({
          proformaReference: 'ref-1',
          obligationId: 'ob-instalment',
        }),
      ).toBe(7_000_000n);
      expect(
        account.entries().map((entry) => [entry.action, entry.version]),
      ).toEqual([
        ['move-to-credit', 1],
        ['spend-credit', 2],
        ['spend-credit', 2],
      ]);
      const [event] = account.releaseEvents() as CreditSpent[];
      expect(event).toBeInstanceOf(CreditSpent);
      expect(event.spends.map((spend) => [spend.title, spend.amount])).toEqual([
        ['پیش‌پرداخت', '5000000'],
        ['قسط 1 فاکتور 10347', '7000000'],
      ]);
    });

    it('refuses more than the credit balance — the balance never goes negative', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(1, [row(12_000_001n, INSTALMENT)], context()),
      ).toThrow(CreditBalanceExceeded);
    });

    it('refuses more than the obligation still owes after the balance', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          1,
          [row(12_000_000n, { amount: 10_000_000n })],
          context(),
        ),
      ).toThrow(ObligationAmountExceeded);
    });

    it('checks the rows, then the amounts, then the balance', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          1,
          [row(99_000_000n), row(1n, { kind: 'forecast' })],
          context(),
        ),
      ).toThrow(ObligationNotFirm);
      expect(() =>
        account.spendCredit(1, [row(99_000_000n), row(0n)], context()),
      ).toThrow(SettlementAmountZero);
    });

    it('refuses a settlement on a pro-forma settled from another account', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          1,
          [row(1n, { settled: settledFrom(OTHER_CODE, 1n) })],
          context(),
        ),
      ).toThrow(ProformaSettledFromAnotherAccount);
    });
  });

  describe('undoSettlement', () => {
    it('undoes an allocation with a reason, keeping it in the history', () => {
      const { account, allocation } = allocated();

      account.undoSettlement(
        1,
        'allocation',
        allocation,
        '  اشتباه ثبت شد  ',
        context(LATER),
        DESCRIBER,
      );

      expect(account.version()).toBe(2);
      expect(account.activeSettlements()).toEqual([]);
      const undone = account.settlements()[0];
      expect(undone.active).toBe(false);
      expect(undone.undo).toEqual({
        by: { userId: 'user-8', name: 'کریمی' },
        at: LATER,
        reason: 'اشتباه ثبت شد',
        version: 2,
      });
      expect(account.receiptAmounts('rcp-520-1', 30_000_000n).unallocated).toBe(
        30_000_000n,
      );
      expect(account.entries().at(-1)).toEqual({
        action: 'undo-allocation',
        by: { userId: 'user-8', name: 'کریمی' },
        at: LATER,
        version: 2,
        reason: 'اشتباه ثبت شد',
        amount: 13_000_000n,
        receiptReference: 'rcp-520-1',
        obligation: {
          proformaReference: 'ref-1',
          obligationId: 'ob-prepayment',
        },
        settlementId: allocation,
      });
      const [event] = account.releaseEvents() as AllocationUndone[];
      expect(event).toBeInstanceOf(AllocationUndone);
      expect(event.reason).toBe('اشتباه ثبت شد');
      expect(event.amount).toBe('13000000');
      expect(event.receipt.label).toBe('دریافت rcp-520-1');
      expect(event.obligation.title).toBe('پیش‌پرداخت');
    });

    it('undoes a credit spend, the credit back in the balance', () => {
      const { account } = withCredit();
      account.spendCredit(1, [row(5_000_000n)], context());
      const spend = account
        .activeSettlements()
        .find((each) => each.kind === 'credit-spend')!;
      account.releaseEvents();

      account.undoSettlement(
        2,
        'credit-spend',
        spend.id,
        'برگشت',
        context(),
        DESCRIBER,
      );

      expect(account.creditBalance()).toBe(12_000_000n);
      expect(account.releaseEvents()[0]).toBeInstanceOf(CreditSpendUndone);
    });

    it('moves credit back to its receipt while the balance holds it', () => {
      const { account, move } = withCredit();

      account.undoSettlement(
        1,
        'credit-move',
        move,
        'برگشت',
        context(),
        DESCRIBER,
      );

      expect(account.creditBalance()).toBe(0n);
      expect(account.receiptAmounts('rcp-520-1', 30_000_000n).unallocated).toBe(
        30_000_000n,
      );
      expect(account.releaseEvents()[0]).toBeInstanceOf(CreditMoveUndone);
    });

    it('refuses to move credit back beyond the balance now, after part of it was spent', () => {
      const { account, move } = withCredit();
      account.spendCredit(1, [row(1n)], context());

      expect(() =>
        account.undoSettlement(
          2,
          'credit-move',
          move,
          'برگشت',
          context(),
          DESCRIBER,
        ),
      ).toThrow(CreditAlreadySpent);
    });

    it('refuses a settlement the account lacks, or of another kind', () => {
      const { account, allocation } = allocated();

      expect(() =>
        account.undoSettlement(
          1,
          'allocation',
          'nope',
          'دلیل',
          context(),
          DESCRIBER,
        ),
      ).toThrow(SettlementNotFound);
      expect(() =>
        account.undoSettlement(
          1,
          'credit-spend',
          allocation,
          'دلیل',
          context(),
          DESCRIBER,
        ),
      ).toThrow(SettlementNotFound);
    });

    it('refuses a settlement already undone, before the reason', () => {
      const { account, allocation } = allocated();
      account.undoSettlement(
        1,
        'allocation',
        allocation,
        'دلیل',
        context(),
        DESCRIBER,
      );

      expect(() =>
        account.undoSettlement(
          2,
          'allocation',
          allocation,
          null,
          context(),
          DESCRIBER,
        ),
      ).toThrow(SettlementAlreadyUndone);
    });

    it.each([null, '', ' '.repeat(3)])(
      'refuses a missing reason (%p)',
      (reason) => {
        const { account, allocation } = allocated();

        expect(() =>
          account.undoSettlement(
            1,
            'allocation',
            allocation,
            reason,
            context(),
            DESCRIBER,
          ),
        ).toThrow(ReasonRequired);
      },
    );

    it('refuses a stale version before looking for the settlement', () => {
      const { account } = allocated();

      expect(() =>
        account.undoSettlement(
          0,
          'allocation',
          'nope',
          null,
          context(),
          DESCRIBER,
        ),
      ).toThrow(CustomerAccountChanged);
    });
  });

  describe('setAside and bringBack', () => {
    it('sets an unused receipt aside with a reason, then brings it back', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.setAside(
        0,
        'rcp-513-1',
        receipt({ reference: 'rcp-513-1' }),
        ' تعدیل حساب مس ',
        context(),
      );

      expect(sut.isSetAside('rcp-513-1')).toBe(true);
      expect(sut.setAsideOf('rcp-513-1')?.setAside.reason).toBe(
        'تعدیل حساب مس',
      );
      expect(sut.receiptAmounts('rcp-513-1', 4_305_000n).unallocated).toBe(0n);
      const [setEvent] = sut.releaseEvents() as ReceiptSetAside[];
      expect(setEvent).toBeInstanceOf(ReceiptSetAside);
      expect(setEvent.reason).toBe('تعدیل حساب مس');

      sut.bringBack(1, 'rcp-513-1', 'اشتباه بود', context(), DESCRIBER);

      expect(sut.isSetAside('rcp-513-1')).toBe(false);
      expect(sut.version()).toBe(2);
      expect(sut.entries().map((entry) => entry.action)).toEqual([
        'set-aside',
        'bring-back',
      ]);
      expect(sut.releaseEvents()[0]).toBeInstanceOf(ReceiptBroughtBack);
    });

    it('allocates from a receipt brought back', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());
      sut.bringBack(1, 'rcp-520-1', 'دلیل', context(), DESCRIBER);

      sut.allocate(2, 'rcp-520-1', receipt(), [row(1n)], context());

      expect(sut.activeSettlements()).toHaveLength(1);
    });

    it('refuses to set aside a receipt something is allocated or moved from', () => {
      const { account } = allocated();
      const { account: credited } = withCredit();

      expect(() =>
        account.setAside(1, 'rcp-520-1', receipt(), 'دلیل', context()),
      ).toThrow(ReceiptHasSettlements);
      expect(() =>
        credited.setAside(1, 'rcp-520-1', receipt(), 'دلیل', context()),
      ).toThrow(ReceiptHasSettlements);
    });

    it('sets aside a receipt whose settlements were all undone', () => {
      const { account, allocation } = allocated();
      account.undoSettlement(
        1,
        'allocation',
        allocation,
        'دلیل',
        context(),
        DESCRIBER,
      );

      account.setAside(2, 'rcp-520-1', receipt(), 'دلیل', context());

      expect(account.isSetAside('rcp-520-1')).toBe(true);
    });

    it('refuses a receipt set aside already, then a missing reason', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());

      expect(() =>
        sut.setAside(1, 'rcp-520-1', receipt(), null, context()),
      ).toThrow(ReceiptAlreadySetAside);
      expect(() =>
        sut.setAside(
          1,
          'rcp-514-1',
          receipt({ reference: 'rcp-514-1' }),
          ' ',
          context(),
        ),
      ).toThrow(ReasonRequired);
    });

    it('refuses a missing receipt before its settlements', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.setAside(0, 'rcp-520-1', null, 'دلیل', context()),
      ).toThrow(ReceiptNotFound);
    });

    it('refuses to bring back a receipt not set aside, then a missing reason', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() =>
        sut.bringBack(0, 'rcp-520-1', null, context(), DESCRIBER),
      ).toThrow(ReceiptNotSetAside);
      sut.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());
      expect(() =>
        sut.bringBack(1, 'rcp-520-1', '', context(), DESCRIBER),
      ).toThrow(ReasonRequired);
    });
  });

  describe('setOpeningCredit', () => {
    it('sets the opening credit with a reason, before and after in its event', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.setOpeningCredit(0, 5_000_000n, 'مانده پیش از شروع', context());

      expect(sut.openingCredit()).toBe(5_000_000n);
      expect(sut.creditBalance()).toBe(5_000_000n);
      expect(
        sut.entries().map((entry) => [entry.action, entry.amount]),
      ).toEqual([['set-opening-credit', 5_000_000n]]);
      const [event] = sut.releaseEvents() as OpeningCreditSet[];
      expect(event).toBeInstanceOf(OpeningCreditSet);
      expect([event.from, event.to, event.reason]).toEqual([
        '0',
        '5000000',
        'مانده پیش از شروع',
      ]);
    });

    it('refuses lowering it below what is spent of it — the balance never goes negative', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setOpeningCredit(0, 5_000_000n, 'دلیل', context());
      sut.spendCredit(1, [row(3_000_000n)], context());

      expect(() =>
        sut.setOpeningCredit(2, 2_999_999n, 'دلیل', context()),
      ).toThrow(CreditBalanceNegative);
      sut.setOpeningCredit(2, 3_000_000n, 'دلیل', context());
      expect(sut.creditBalance()).toBe(0n);
    });

    it('refuses a missing reason before the balance', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setOpeningCredit(0, 5_000_000n, 'دلیل', context());
      sut.spendCredit(1, [row(5_000_000n)], context());

      expect(() => sut.setOpeningCredit(2, 0n, null, context())).toThrow(
        ReasonRequired,
      );
    });

    it('refuses a stale version first', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(() => sut.setOpeningCredit(1, 0n, null, context())).toThrow(
        CustomerAccountChanged,
      );
    });
  });

  describe('fromPersistence', () => {
    it('reads its version from its history, and tells what was written since', () => {
      const { account } = allocated();
      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 1,
        settlements: account.settlements(),
        setAsides: [],
        entries: account.entries(),
      });

      sut.moveToCredit(1, 'rcp-520-1', receipt(), 1_000_000n, context());
      sut.undoSettlement(
        2,
        'allocation',
        account.settlements()[0].id,
        'دلیل',
        context(),
        DESCRIBER,
      );

      expect(sut.loadedVersion()).toBe(1);
      expect(sut.version()).toBe(3);
      expect(sut.settlementsSinceLoad().map((each) => each.kind)).toEqual([
        'credit-move',
      ]);
      expect(sut.settlementsUndoneSinceLoad().map((each) => each.kind)).toEqual(
        ['allocation'],
      );
      expect(sut.entriesSinceLoad().map((entry) => entry.action)).toEqual([
        'move-to-credit',
        'undo-allocation',
      ]);
    });

    it('tells the set-asides made and brought back since it was loaded', () => {
      const first = CustomerAccount.opened(CODE);
      first.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());
      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 1,
        settlements: [],
        setAsides: first.setAsides(),
        entries: first.entries(),
      });

      sut.bringBack(1, 'rcp-520-1', 'دلیل', context(), DESCRIBER);
      sut.setAside(
        2,
        'rcp-514-1',
        receipt({ reference: 'rcp-514-1' }),
        'دلیل',
        context(),
      );

      expect(
        sut.setAsidesSinceLoad().map((each) => each.receiptReference),
      ).toEqual(['rcp-514-1']);
      expect(
        sut
          .setAsidesBroughtBackSinceLoad()
          .map((each) => each.receiptReference),
      ).toEqual(['rcp-520-1']);
    });

    it('refuses a stored account whose credit balance is negative', () => {
      const spend = {
        id: 'spend-1',
        kind: 'credit-spend' as const,
        receiptReference: null,
        obligation: {
          proformaReference: 'ref-1',
          obligationId: 'ob-prepayment',
        },
        amount: 1n,
        by: { userId: 'user-8', name: 'کریمی' },
        at: NOW,
        version: 1,
        undo: null,
      };

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 0,
          settlements: [spend],
          setAsides: [],
          entries: [],
        }),
      ).toThrow(/negative/);
    });

    it('refuses a stored account with a receipt set aside twice at once', () => {
      const first = CustomerAccount.opened(CODE);
      first.setAside(0, 'rcp-520-1', receipt(), 'دلیل', context());
      const [setAside] = first.setAsides();

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 1,
          settlements: [],
          setAsides: [setAside, setAside],
          entries: first.entries(),
        }),
      ).toThrow(/twice/);
    });

    it('refuses a stored account whose history is at another version than it', () => {
      const { account } = allocated();

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 2,
          settlements: account.settlements(),
          setAsides: [],
          entries: account.entries(),
        }),
      ).toThrow(/version 2 but its history at 1/);
    });

    it('reads an account loaded without its history at its stored version', () => {
      const { account } = allocated();

      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 1,
        settlements: account.settlements(),
        setAsides: [],
        entries: [],
      });

      expect(sut.version()).toBe(1);
      expect(sut.receiptAmounts('rcp-520-1', 30_000_000n).allocated).toBe(
        13_000_000n,
      );
    });
  });

  describe('what it hands out', () => {
    it('hands out frozen copies of its settlements and set-asides, which change nothing of it', () => {
      const { account } = allocated();
      account.setAside(
        1,
        'rcp-514-1',
        receipt({ reference: 'rcp-514-1' }),
        'دلیل',
        context(),
      );
      const [settlement] = account.settlements();
      const [setAside] = account.setAsides();

      expect(Object.isFrozen(settlement)).toBe(true);
      expect(Object.isFrozen(setAside)).toBe(true);
      expect('markUndone' in settlement).toBe(false);
      expect('bringBack' in setAside).toBe(false);
      expect(() => {
        (settlement as { active: boolean }).active = false;
      }).toThrow(TypeError);
      expect(account.activeSettlements()).toHaveLength(1);
    });

    it('tells what an undo concerns: the settlement’s receipt and obligation', () => {
      const { account, allocation } = allocated();
      const { account: credited, move } = withCredit();

      expect(account.concernedBy('allocation', allocation)).toEqual({
        receipts: ['rcp-520-1'],
        obligations: [
          { proformaReference: 'ref-1', obligationId: 'ob-prepayment' },
        ],
      });
      expect(credited.concernedBy('credit-move', move)).toEqual({
        receipts: ['rcp-520-1'],
        obligations: [],
      });
    });

    it('concerns nothing for a settlement it does not have, or of another kind', () => {
      const { account, allocation } = allocated();

      expect(account.concernedBy('allocation', 'nope')).toBeNull();
      expect(account.concernedBy('credit-spend', allocation)).toBeNull();
    });
  });
});
