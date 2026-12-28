import { allocatedToSales } from '../application/support/account-fixtures';
import {
  AccountDescriber,
  AccountWriteContext,
  CustomerAccount,
} from './customer-account.aggregate';
import { AllocationUndone } from './events/allocation-undone.event';
import { ChequeAwaitingCollection } from './events/cheque-awaiting-collection.event';
import { ChequeReturnedToUnpaid } from './events/cheque-returned-to-unpaid.event';
import { CreditMoveUndone } from './events/credit-move-undone.event';
import { CreditSpendUndone } from './events/credit-spend-undone.event';
import { CreditSpent } from './events/credit-spent.event';
import { MovedToCredit } from './events/moved-to-credit.event';
import { OpeningCreditSet } from './events/opening-credit-set.event';
import { ReceiptAllocated } from './events/receipt-allocated.event';
import { ReceiptAllocatedToSales } from './events/receipt-allocated-to-sales.event';
import { ReceiptSetAside } from './events/receipt-set-aside.event';
import { BouncedChequeUnused } from './exceptions/bounced-cheque-unused.exception';
import { ChequeAlreadyAwaiting } from './exceptions/cheque-already-awaiting.exception';
import { ChequeIsBounced } from './exceptions/cheque-is-bounced.exception';
import { ChequeNotBounced } from './exceptions/cheque-not-bounced.exception';
import { CreditAlreadySpent } from './exceptions/credit-already-spent.exception';
import { CreditBalanceExceeded } from './exceptions/credit-balance-exceeded.exception';
import { CreditBalanceNegative } from './exceptions/credit-balance-negative.exception';
import { CustomerAccountChanged } from './exceptions/customer-account-changed.exception';
import { InvoiceObligationNotFound } from './exceptions/invoice-obligation-not-found.exception';
import { InvoiceSettledFromAnotherAccount } from './exceptions/invoice-settled-from-another-account.exception';
import { ObligationAmountExceeded } from './exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFirm } from './exceptions/obligation-not-firm.exception';
import { ObligationNotFound } from './exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from './exceptions/obligation-of-another-customer.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import { ReceiptAlreadySetAside } from './exceptions/receipt-already-set-aside.exception';
import { ReceiptAlreadyToSales } from './exceptions/receipt-already-to-sales.exception';
import { ReceiptAmountExceeded } from './exceptions/receipt-amount-exceeded.exception';
import { ReceiptHasSettlements } from './exceptions/receipt-has-settlements.exception';
import { ReceiptNotFound } from './exceptions/receipt-not-found.exception';
import { ReceiptNotToSales } from './exceptions/receipt-not-to-sales.exception';
import { SalesInvoiceNotFound } from './exceptions/sales-invoice-not-found.exception';
import { SettlementAlreadyUndone } from './exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from './exceptions/settlement-amount-zero.exception';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { SettlementProformaNotFound } from './exceptions/settlement-proforma-not-found.exception';
import { CalendarDate } from './value/calendar-date.vo';
import { ChequeStanding } from './value/cheque-standing';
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
    source: { document: 'proforma', reference: 'ref-1' },
    documentNumber: '1405090801',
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
  obligation: ({ source }) => ({
    source,
    documentNumber: '1405090801',
    title: 'پیش‌پرداخت',
  }),
};

/** What a refused write must leave as it was. */
function snapshot(account: CustomerAccount) {
  return {
    version: account.version(),
    settlements: account.settlements(),
    entries: account.entries(),
    waits: account.chequeWaits(),
    triage: account.triageDecisions(),
  };
}

/** An account whose receipts `references` are allocated to sales, one write each, events released. */
function salesAccount(...references: string[]): CustomerAccount {
  return allocatedToSales(
    CustomerAccount.opened(CODE),
    ...(references.length === 0 ? ['rcp-520-1'] : references),
  );
}

/** An account with 13,000,000 of receipt 520, allocated to sales, allocated to the prepayment (version 2), events released. `others` are allocated to sales too, a version each. */
function allocated(...others: string[]): {
  account: CustomerAccount;
  allocation: string;
} {
  const account = salesAccount('rcp-520-1', ...others);
  account.allocate(
    account.version(),
    'rcp-520-1',
    receipt(),
    [row(13_000_000n)],
    context(),
  );
  account.releaseEvents();
  return { account, allocation: account.activeSettlements()[0].id };
}

const OTHER_CODE = '02/1/002';

/** What the accounts settled of the prepayment, read under the customer lock: `amount` from the account of `detailCode`. */
function settledFrom(detailCode: string, amount: bigint): SettledObligations {
  return SettledObligations.underLock([
    {
      id: `settled-by-${detailCode}`,
      kind: 'allocation',
      accountDetailCode: detailCode,
      source: { document: 'proforma', reference: 'ref-1' },
      obligationId: 'ob-prepayment',
      amount,
      receiptReference: 'rcp-9-1',
      awaitedBounces: [],
      returnDecisionId: null,
      at: NOW,
    },
  ]);
}

/** What `account` settled itself, as the lock's read of the settlements returns it. */
function settledBy(account: CustomerAccount): SettledObligations {
  return SettledObligations.underLock(
    account
      .activeSettlements()
      .filter((settlement) => settlement.obligation !== null)
      .map((settlement) => ({
        id: settlement.id,
        kind: settlement.kind as 'allocation' | 'credit-spend',
        accountDetailCode: account.detailCode(),
        source: settlement.obligation!.source,
        obligationId: settlement.obligation!.obligationId,
        amount: settlement.amount,
        receiptReference: settlement.receiptReference,
        awaitedBounces: [],
        returnDecisionId: null,
        at: settlement.at,
      })),
  );
}

/** An account with 12,000,000 of receipt 520, allocated to sales, moved to credit (version 2), events released. */
function withCredit(): { account: CustomerAccount; move: string } {
  const account = salesAccount();
  account.moveToCredit(
    account.version(),
    'rcp-520-1',
    receipt(),
    12_000_000n,
    context(),
  );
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
      const sut = salesAccount();

      sut.allocate(
        sut.version(),
        'rcp-520-1',
        receipt(),
        [row(13_000_000n), row(17_000_000n, INSTALMENT)],
        context(),
      );

      expect(sut.version()).toBe(2);
      expect(sut.receiptAmounts('rcp-520-1', 30_000_000n, false)).toEqual({
        allocated: 30_000_000n,
        toCredit: 0n,
        unallocated: 0n,
      });
      expect(
        sut.settledOn({
          source: { document: 'proforma', reference: 'ref-1' },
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
          version: 2,
        },
        {
          kind: 'allocation',
          receipt: 'rcp-520-1',
          obligation: 'ob-instalment',
          amount: 17_000_000n,
          version: 2,
        },
      ]);
      expect(
        sut
          .entries()
          .map((entry) => [entry.action, entry.version, entry.amount]),
      ).toEqual([
        ['to-sales', 1, null],
        ['allocate', 2, 13_000_000n],
        ['allocate', 2, 17_000_000n],
      ]);
    });

    it('records one event with the receipt and the rows as they stood', () => {
      const sut = salesAccount();

      sut.allocate(
        sut.version(),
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
          source: { document: 'proforma', reference: 'ref-1' },
          documentNumber: '1405090801',
          title: 'پیش‌پرداخت',
          amount: '13000000',
        },
        {
          source: { document: 'proforma', reference: 'ref-1' },
          documentNumber: '1405090801',
          title: 'قسط 1 فاکتور 10347',
          amount: '17000000',
        },
      ]);
    });

    it('allocates two receipts to one obligation', () => {
      const { account } = allocated('chq-512-594227');

      account.allocate(
        account.version(),
        'chq-512-594227',
        receipt({
          reference: 'chq-512-594227',
          kind: 'cheque',
          cheque: {
            number: '594227',
            bank: null,
            dueDate: CalendarDate.fromString('2026-10-18'),
            standing: { state: 'in-hand', bounce: null },
          },
          description: null,
        }),
        [row(7_000_000n, { settled: settledBy(account) })],
        context(),
      );

      expect(
        account.settledOn({
          source: { document: 'proforma', reference: 'ref-1' },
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
      const sut = salesAccount();

      expect(() =>
        sut.allocate(sut.version(), 'rcp-520-1', null, [row(1n)], context()),
      ).toThrow(ReceiptNotFound);
    });

    it('refuses a receipt of another customer as not found', () => {
      const sut = salesAccount();
      const others = receipt({
        customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      });

      expect(() =>
        sut.allocate(sut.version(), 'rcp-520-1', others, [row(1n)], context()),
      ).toThrow(ReceiptNotFound);
    });

    it('refuses a receipt not allocated to sales, before the rows', () => {
      const sut = CustomerAccount.opened(CODE);
      const missing = rowFor(
        {
          found: 'no-document',
          source: { document: 'proforma', reference: 'ref-9' },
          obligationId: 'x',
        },
        1n,
      );

      expect(() =>
        sut.allocate(
          sut.version(),
          'rcp-520-1',
          receipt(),
          [missing],
          context(),
        ),
      ).toThrow(ReceiptNotToSales);
    });

    it.each([
      [
        'a pro-forma not in the sales data now',
        rowFor(
          {
            found: 'no-document',
            source: { document: 'proforma', reference: 'ref-9' },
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
            source: { document: 'proforma', reference: 'ref-1' },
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
      const sut = salesAccount();

      expect(() =>
        sut.allocate(
          sut.version(),
          'rcp-520-1',
          receipt(),
          [refused],
          context(),
        ),
      ).toThrow(Refusal);
    });

    it('checks each row whole before the next, and every row before the amounts', () => {
      const sut = salesAccount();

      expect(() =>
        sut.allocate(
          sut.version(),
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
        const sut = salesAccount();

        expect(() =>
          sut.allocate(
            sut.version(),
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
          account.version(),
          'rcp-520-1',
          receipt(),
          [row(17_000_001n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses more than the receipt has unallocated across rows, before the obligation', () => {
      const sut = salesAccount();

      expect(() =>
        sut.allocate(
          sut.version(),
          'rcp-520-1',
          receipt(),
          [row(25_000_000n), row(6_000_000n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses more than the obligation still owes, its settlements counted (over-settling)', () => {
      const { account } = allocated('rcp-514-1');
      const second = receipt({
        reference: 'rcp-514-1',
        voucherNumber: '514',
        amount: 47_500_000n,
      });

      expect(() =>
        account.allocate(
          account.version(),
          'rcp-514-1',
          second,
          [row(7_000_001n, { settled: settledBy(account) })],
          context(),
        ),
      ).toThrow(ObligationAmountExceeded);
    });

    it('refuses settlements of the obligation read without the lock', () => {
      const sut = salesAccount();

      expect(() =>
        sut.allocate(
          sut.version(),
          'rcp-520-1',
          receipt(),
          [row(1n, { settled: SettledObligations.of([]) })],
          context(),
        ),
      ).toThrow(/not read under the lock/);
    });

    it('refuses settlements of the obligation that lack its own — read from another state of it', () => {
      const { account } = allocated('rcp-514-1');
      const second = receipt({ reference: 'rcp-514-1', voucherNumber: '514' });

      expect(() =>
        account.allocate(
          account.version(),
          'rcp-514-1',
          second,
          [row(1n)],
          context(),
        ),
      ).toThrow(/lack/);
    });

    it('sums the rows on one obligation against what it still owes', () => {
      const sut = salesAccount();

      expect(() =>
        sut.allocate(
          sut.version(),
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
          account.version(),
          'rcp-520-1',
          receipt(),
          [row(40_000_000n, INSTALMENT)],
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
      expect(account.version()).toBe(2);
      expect(account.activeSettlements()).toHaveLength(1);
      expect(account.releaseEvents()).toEqual([]);
    });
  });

  describe('moveToCredit', () => {
    it('moves part of a receipt to the customer’s credit', () => {
      const sut = salesAccount();

      sut.moveToCredit(
        sut.version(),
        'rcp-520-1',
        receipt(),
        12_000_000n,
        context(),
      );

      expect(sut.version()).toBe(2);
      expect(sut.creditBalance()).toBe(12_000_000n);
      expect(sut.receiptAmounts('rcp-520-1', 30_000_000n, false)).toEqual({
        allocated: 0n,
        toCredit: 12_000_000n,
        unallocated: 18_000_000n,
      });
      expect(sut.entries().map((entry) => entry.action)).toEqual([
        'to-sales',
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
        account.moveToCredit(
          account.version(),
          'rcp-520-1',
          receipt(),
          17_000_001n,
          context(),
        ),
      ).toThrow(ReceiptAmountExceeded);
    });

    it('refuses an amount not above 0 before what is left', () => {
      const sut = salesAccount();

      expect(() =>
        sut.moveToCredit(sut.version(), 'rcp-520-1', receipt(), 0n, context()),
      ).toThrow(SettlementAmountZero);
    });

    it('refuses a receipt not allocated to sales, a missing one and a stale version, in that order backwards', () => {
      const sut = allocatedToSales(CustomerAccount.opened(CODE), 'rcp-514-1');

      expect(() =>
        sut.moveToCredit(0, 'rcp-520-1', null, 0n, context()),
      ).toThrow(CustomerAccountChanged);
      expect(() =>
        sut.moveToCredit(sut.version(), 'rcp-520-1', null, 0n, context()),
      ).toThrow(ReceiptNotFound);
      expect(() =>
        sut.moveToCredit(sut.version(), 'rcp-520-1', receipt(), 0n, context()),
      ).toThrow(ReceiptNotToSales);
    });
  });

  describe('spendCredit', () => {
    it('spends credit on obligations as one write', () => {
      const { account } = withCredit();

      account.spendCredit(
        account.version(),
        [row(5_000_000n), row(7_000_000n, INSTALMENT)],
        context(),
      );

      expect(account.version()).toBe(3);
      expect(account.creditBalance()).toBe(0n);
      expect(
        account.settledOn({
          source: { document: 'proforma', reference: 'ref-1' },
          obligationId: 'ob-instalment',
        }),
      ).toBe(7_000_000n);
      expect(
        account.entries().map((entry) => [entry.action, entry.version]),
      ).toEqual([
        ['to-sales', 1],
        ['move-to-credit', 2],
        ['spend-credit', 3],
        ['spend-credit', 3],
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
        account.spendCredit(
          account.version(),
          [row(12_000_001n, INSTALMENT)],
          context(),
        ),
      ).toThrow(CreditBalanceExceeded);
    });

    it('refuses more than the obligation still owes after the balance', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          account.version(),
          [row(12_000_000n, { amount: 10_000_000n })],
          context(),
        ),
      ).toThrow(ObligationAmountExceeded);
    });

    it('checks the rows, then the amounts, then the balance', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          account.version(),
          [row(99_000_000n), row(1n, { kind: 'forecast' })],
          context(),
        ),
      ).toThrow(ObligationNotFirm);
      expect(() =>
        account.spendCredit(
          account.version(),
          [row(99_000_000n), row(0n)],
          context(),
        ),
      ).toThrow(SettlementAmountZero);
    });

    it('refuses a settlement on a pro-forma settled from another account', () => {
      const { account } = withCredit();

      expect(() =>
        account.spendCredit(
          account.version(),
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
        account.version(),
        'allocation',
        allocation,
        '  اشتباه ثبت شد  ',
        context(LATER),
        DESCRIBER,
      );

      expect(account.version()).toBe(3);
      expect(account.activeSettlements()).toEqual([]);
      const undone = account.settlements()[0];
      expect(undone.active).toBe(false);
      expect(undone.undo).toEqual({
        by: { userId: 'user-8', name: 'کریمی' },
        at: LATER,
        reason: 'اشتباه ثبت شد',
        version: 3,
      });
      expect(
        account.receiptAmounts('rcp-520-1', 30_000_000n, false).unallocated,
      ).toBe(30_000_000n);
      expect(account.entries().at(-1)).toEqual({
        action: 'undo-allocation',
        by: { userId: 'user-8', name: 'کریمی' },
        at: LATER,
        version: 3,
        reason: 'اشتباه ثبت شد',
        amount: 13_000_000n,
        receiptReference: 'rcp-520-1',
        obligation: {
          source: { document: 'proforma', reference: 'ref-1' },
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
      account.spendCredit(account.version(), [row(5_000_000n)], context());
      const spend = account
        .activeSettlements()
        .find((each) => each.kind === 'credit-spend')!;
      account.releaseEvents();

      account.undoSettlement(
        account.version(),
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
        account.version(),
        'credit-move',
        move,
        'برگشت',
        context(),
        DESCRIBER,
      );

      expect(account.creditBalance()).toBe(0n);
      expect(
        account.receiptAmounts('rcp-520-1', 30_000_000n, false).unallocated,
      ).toBe(30_000_000n);
      expect(account.releaseEvents()[0]).toBeInstanceOf(CreditMoveUndone);
    });

    it('refuses to move credit back beyond the balance now, after part of it was spent', () => {
      const { account, move } = withCredit();
      account.spendCredit(account.version(), [row(1n)], context());

      expect(() =>
        account.undoSettlement(
          account.version(),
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
          account.version(),
          'allocation',
          'nope',
          'دلیل',
          context(),
          DESCRIBER,
        ),
      ).toThrow(SettlementNotFound);
      expect(() =>
        account.undoSettlement(
          account.version(),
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
        account.version(),
        'allocation',
        allocation,
        'دلیل',
        context(),
        DESCRIBER,
      );

      expect(() =>
        account.undoSettlement(
          account.version(),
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
            account.version(),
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

  describe('receipt triage', () => {
    const REF = 'rcp-520-1';

    /** An account whose receipt 520 is set aside (version 1), events released. */
    function withSetAside(): CustomerAccount {
      const account = CustomerAccount.opened(CODE);
      account.setAsideReceipt(0, REF, receipt(), 'تعدیل حساب مس', context());
      account.releaseEvents();
      return account;
    }

    it('a receipt with no decision is pending', () => {
      const sut = CustomerAccount.opened(CODE);

      expect(sut.receiptStateOf(REF)).toBe('pending');
      expect(sut.decisionsOf(REF)).toEqual([]);
    });

    it('allocating a pending receipt to sales needs no reason and makes it to-sales', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.allocateToSales(0, REF, receipt(), null, context());

      expect(sut.receiptStateOf(REF)).toBe('to-sales');
      expect(sut.receiptStateOf('rcp-514-1')).toBe('pending');
      expect(sut.decisionsOf(REF)).toEqual([
        {
          id: expect.any(String) as unknown,
          receiptReference: REF,
          kind: 'to-sales',
          by: { userId: 'user-8', name: 'کریمی' },
          at: NOW,
          reason: null,
          version: 1,
        },
      ]);
    });

    it('setting aside makes it set-aside, with the reason trimmed', () => {
      const sut = CustomerAccount.opened(CODE);

      sut.setAsideReceipt(0, REF, receipt(), ' تعدیل حساب مس ', context());

      expect(sut.receiptStateOf(REF)).toBe('set-aside');
      expect(sut.decisionsOf(REF).at(-1)?.reason).toBe('تعدیل حساب مس');
    });

    it('is no act of sales: the account is known to sales only once something else is on it', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.allocateToSales(0, REF, receipt(), null, context());
      sut.setAsideReceipt(1, REF, receipt(), 'تعدیل حساب مس', context());

      const triagedAlone = sut.hasSalesWrites();
      sut.setOpeningCredit(2, 1000n, 'مانده', context());

      expect(triagedAlone).toBe(false);
      expect(sut.hasSalesWrites()).toBe(true);
    });

    it('is no act of sales, but a settlement of the same version is: what the migration leaves of a receipt used before triage', () => {
      const used = allocatedToSales(CustomerAccount.opened(CODE), REF);
      used.moveToCredit(1, REF, receipt(), 1000n, context());
      const [decision] = used.triageDecisions();

      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 1,
        settlements: used
          .settlements()
          .map((settlement) => ({ ...settlement, version: 1 })),
        triageDecisions: [{ ...decision, version: 1 }],
        chequeWaits: [],
        entries: [],
      });

      expect(sut.hasSalesWrites()).toBe(true);
    });

    it.each([null, '', ' '.repeat(3)])(
      'setting aside without a reason (%p) throws ReasonRequired and leaves it pending',
      (reason) => {
        const sut = CustomerAccount.opened(CODE);
        const before = snapshot(sut);

        expect(() =>
          sut.setAsideReceipt(0, REF, receipt(), reason, context()),
        ).toThrow(ReasonRequired);
        expect(sut.receiptStateOf(REF)).toBe('pending');
        expect(snapshot(sut)).toEqual(before);
        expect(sut.releaseEvents()).toEqual([]);
      },
    );

    it('a set-aside receipt is allocated to sales only with a reason', () => {
      const sut = withSetAside();

      expect(() =>
        sut.allocateToSales(1, REF, receipt(), ' ', context()),
      ).toThrow(ReasonRequired);
      expect(sut.receiptStateOf(REF)).toBe('set-aside');

      sut.allocateToSales(1, REF, receipt(), ' اشتباه بود ', context(LATER));

      expect(sut.receiptStateOf(REF)).toBe('to-sales');
      expect(
        sut
          .decisionsOf(REF)
          .map(({ kind, reason, at, version }) => [kind, reason, at, version]),
      ).toEqual([
        ['set-aside', 'تعدیل حساب مس', NOW, 1],
        ['to-sales', 'اشتباه بود', LATER, 2],
      ]);
    });

    it('a to-sales receipt with an active allocation, or credit move, can’t be set aside', () => {
      const { account } = allocated();
      const { account: credited } = withCredit();

      for (const sut of [account, credited]) {
        expect(() =>
          sut.setAsideReceipt(sut.version(), REF, receipt(), null, context()),
        ).toThrow(ReceiptHasSettlements);
        expect(sut.receiptStateOf(REF)).toBe('to-sales');
      }
    });

    it('a to-sales receipt whose allocations are all undone can be set aside', () => {
      const { account: sut, allocation } = allocated();
      sut.undoSettlement(
        sut.version(),
        'allocation',
        allocation,
        'دلیل',
        context(),
        DESCRIBER,
      );

      sut.setAsideReceipt(sut.version(), REF, receipt(), 'دلیل', context());

      expect(sut.receiptStateOf(REF)).toBe('set-aside');
    });

    it('allocating or moving to credit from a pending or set-aside receipt throws ReceiptNotToSales', () => {
      for (const sut of [CustomerAccount.opened(CODE), withSetAside()]) {
        expect(() =>
          sut.allocate(sut.version(), REF, receipt(), [row(0n)], context()),
        ).toThrow(ReceiptNotToSales);
        expect(() =>
          sut.moveToCredit(sut.version(), REF, receipt(), 0n, context()),
        ).toThrow(ReceiptNotToSales);
      }
    });

    it('refuses a bounced cheque not allocated to sales as such, not as bounced', () => {
      const sut = CustomerAccount.opened(CODE);
      const cheque = receipt({
        kind: 'cheque',
        cheque: {
          number: '594227',
          bank: null,
          dueDate: CalendarDate.fromString('2026-12-19'),
          standing: {
            state: 'bounced',
            bounce: {
              reference: 'mv-3',
              on: CalendarDate.fromString('2026-12-20'),
            },
          },
        },
      });

      expect(() => sut.moveToCredit(0, REF, cheque, 1n, context())).toThrow(
        ReceiptNotToSales,
      );
    });

    it('allocating an already to-sales receipt throws ReceiptAlreadyToSales', () => {
      const sut = salesAccount();

      expect(() =>
        sut.allocateToSales(1, REF, receipt(), null, context()),
      ).toThrow(ReceiptAlreadyToSales);
      expect(sut.version()).toBe(1);
    });

    it('setting aside a receipt set aside already throws ReceiptAlreadySetAside, before the reason', () => {
      const sut = withSetAside();

      expect(() =>
        sut.setAsideReceipt(1, REF, receipt(), null, context()),
      ).toThrow(ReceiptAlreadySetAside);
    });

    it.each<
      [string, (sut: CustomerAccount, version: number, held: Receipt) => void]
    >([
      [
        'allocating to sales',
        (sut, version, held) =>
          sut.allocateToSales(version, REF, held, null, context()),
      ],
      [
        'setting aside',
        (sut, version, held) =>
          sut.setAsideReceipt(version, REF, held, null, context()),
      ],
    ])(
      '%s refuses a stale version first, then a receipt that is not this customer’s now',
      (_, decide) => {
        const sut = withSetAside();
        const others = receipt({
          customer: { detailCode: OTHER_CODE, name: 'الکتریک پارس' },
        });

        expect(() => decide(sut, 0, others)).toThrow(CustomerAccountChanged);
        expect(() => decide(sut, 1, others)).toThrow(ReceiptNotFound);
      },
    );

    // Nosa may move a receipt to another detail code: decisions are per account.
    it('keeps the decision when the receipt becomes another customer’s, where it is pending', () => {
      const sut = withSetAside();
      const moved = receipt({
        customer: { detailCode: OTHER_CODE, name: 'الکتریک پارس' },
      });
      const others = CustomerAccount.opened(OTHER_CODE);

      expect(others.receiptStateOf(REF)).toBe('pending');
      others.allocateToSales(0, REF, moved, null, context());

      expect(others.receiptStateOf(REF)).toBe('to-sales');
      expect(sut.decisionsOf(REF).map(({ kind }) => kind)).toEqual([
        'set-aside',
      ]);
    });

    it('each decision is one write: version + 1, one event, the act’s version is the new version', () => {
      const sut = CustomerAccount.opened(CODE);
      const about = {
        reference: REF,
        label: 'دریافت سند 520',
        description: 'واریز به ملی 6007',
      };
      const NAME = 'مهندس پور جعفری';

      sut.allocateToSales(0, REF, receipt(), null, context());
      expect(sut.version()).toBe(1);
      expect(sut.releaseEvents()).toEqual([
        new ReceiptAllocatedToSales(CODE, NAME, null, about, 'pending'),
      ]);

      sut.setAsideReceipt(1, REF, receipt(), 'دلیل', context());
      expect(sut.version()).toBe(2);
      expect(sut.releaseEvents()).toEqual([
        new ReceiptSetAside(CODE, NAME, 'دلیل', about, 'to-sales'),
      ]);

      sut.allocateToSales(2, REF, receipt(), 'اشتباه', context());
      expect(sut.version()).toBe(3);
      expect(sut.releaseEvents()).toEqual([
        new ReceiptAllocatedToSales(CODE, NAME, 'اشتباه', about, 'set-aside'),
      ]);

      expect(sut.decisionsOf(REF).map(({ version }) => version)).toEqual([
        1, 2, 3,
      ]);
      expect(
        sut
          .entries()
          .map(({ action, version, reason, receiptReference }) => [
            action,
            version,
            reason,
            receiptReference,
          ]),
      ).toEqual([
        ['to-sales', 1, null, REF],
        ['set-aside', 2, 'دلیل', REF],
        ['to-sales', 3, 'اشتباه', REF],
      ]);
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
      sut.spendCredit(sut.version(), [row(3_000_000n)], context());

      expect(() =>
        sut.setOpeningCredit(2, 2_999_999n, 'دلیل', context()),
      ).toThrow(CreditBalanceNegative);
      sut.setOpeningCredit(2, 3_000_000n, 'دلیل', context());
      expect(sut.creditBalance()).toBe(0n);
    });

    it('refuses a missing reason before the balance', () => {
      const sut = CustomerAccount.opened(CODE);
      sut.setOpeningCredit(0, 5_000_000n, 'دلیل', context());
      sut.spendCredit(sut.version(), [row(5_000_000n)], context());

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
        version: 2,
        settlements: account.settlements(),
        triageDecisions: account.triageDecisions(),
        chequeWaits: [],
        entries: account.entries(),
      });

      sut.moveToCredit(
        sut.version(),
        'rcp-520-1',
        receipt(),
        1_000_000n,
        context(),
      );
      sut.undoSettlement(
        sut.version(),
        'allocation',
        account.settlements()[0].id,
        'دلیل',
        context(),
        DESCRIBER,
      );

      expect(sut.loadedVersion()).toBe(2);
      expect(sut.version()).toBe(4);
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

    it('tells the triage decisions made since it was loaded', () => {
      const first = salesAccount();
      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 1,
        settlements: [],
        triageDecisions: first.triageDecisions(),
        chequeWaits: [],
        entries: first.entries(),
      });
      expect(sut.receiptStateOf('rcp-520-1')).toBe('to-sales');
      expect(sut.decisionsSinceLoad()).toEqual([]);

      sut.setAsideReceipt(1, 'rcp-520-1', receipt(), 'دلیل', context());

      expect(sut.decisionsSinceLoad()).toEqual([
        sut.decisionsOf('rcp-520-1').at(-1),
      ]);
      expect(sut.triageDecisions()).toHaveLength(2);
    });

    it('refuses a stored account whose credit balance is negative', () => {
      const spend = {
        id: 'spend-1',
        kind: 'credit-spend' as const,
        receiptReference: null,
        obligation: {
          source: { document: 'proforma' as const, reference: 'ref-1' },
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
          triageDecisions: [],
          chequeWaits: [],
          entries: [],
        }),
      ).toThrow(/negative/);
    });

    it('refuses a stored account with a receipt decided alike twice in a row', () => {
      const first = salesAccount();
      const [decision] = first.triageDecisions();

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 1,
          settlements: [],
          triageDecisions: [decision, decision],
          chequeWaits: [],
          entries: first.entries(),
        }),
      ).toThrow(/twice/);
    });

    it('refuses a stored account that uses a receipt not allocated to sales', () => {
      const { account } = allocated();

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 2,
          settlements: account.settlements(),
          triageDecisions: [],
          chequeWaits: [],
          entries: account.entries(),
        }),
      ).toThrow(/uses receipt rcp-520-1, which is pending/);
    });

    it('refuses a stored account whose history is at another version than it', () => {
      const { account } = allocated();

      expect(() =>
        CustomerAccount.fromPersistence({
          detailCode: CODE,
          openingCredit: 0n,
          version: 3,
          settlements: account.settlements(),
          triageDecisions: account.triageDecisions(),
          chequeWaits: [],
          entries: account.entries(),
        }),
      ).toThrow(/version 3 but its history at 2/);
    });

    it('reads an account loaded without its history at its stored version', () => {
      const { account } = allocated();

      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 2,
        settlements: account.settlements(),
        triageDecisions: account.triageDecisions(),
        chequeWaits: [],
        entries: [],
      });

      expect(sut.version()).toBe(2);
      expect(
        sut.receiptAmounts('rcp-520-1', 30_000_000n, false).allocated,
      ).toBe(13_000_000n);
    });
  });

  describe('a bounced cheque (area 5)', () => {
    /** Cheque 594227 of 8,000,000, bounced by the move `mv-3` unless said. */
    function cheque(standing: ChequeStanding = bouncedBy('mv-3')): Receipt {
      return receipt({
        reference: 'chq-1',
        kind: 'cheque',
        description: null,
        amount: 8_000_000n,
        cheque: {
          number: '594227',
          bank: null,
          dueDate: CalendarDate.fromString('2026-12-19'),
          standing,
        },
      });
    }

    function bouncedBy(reference: string): ChequeStanding {
      return {
        state: 'bounced',
        bounce: { reference, on: CalendarDate.fromString('2026-12-20') },
      };
    }

    const IN_HAND: ChequeStanding = { state: 'in-hand', bounce: null };

    /** 5,000,000 of the cheque allocated, 3,000,000 moved to credit before it bounced (version 3), events released. */
    function used(): CustomerAccount {
      const account = salesAccount('chq-1');
      account.allocate(
        account.version(),
        'chq-1',
        cheque(IN_HAND),
        [row(5_000_000n)],
        context(),
      );
      account.moveToCredit(
        account.version(),
        'chq-1',
        cheque(IN_HAND),
        3_000_000n,
        context(),
      );
      account.releaseEvents();
      return account;
    }

    type Decision = (
      account: CustomerAccount,
      held: Receipt | null,
      reason?: string | null,
      version?: number,
    ) => void;

    const DECISIONS: [string, Decision][] = [
      [
        'back to unpaid',
        (account, held, reason = 'برگشت خورد', version = 3) =>
          account.returnChequeToUnpaid(
            version,
            held?.reference ?? 'chq-1',
            held,
            reason,
            DESCRIBER,
            context(LATER),
          ),
      ],
      [
        'awaiting collection',
        (account, held, reason = 'دوباره واگذار می‌شود', version = 3) =>
          account.awaitCheque(
            version,
            held?.reference ?? 'chq-1',
            held,
            reason,
            context(LATER),
          ),
      ],
    ];
    const [[, returnToUnpaid], [, awaitCollection]] = DECISIONS;

    it('returns every allocation and credit move of a bounced cheque in one write', () => {
      const sut = used();

      returnToUnpaid(sut, cheque(), '  برگشت خورد ');

      expect(sut.activeSettlements()).toEqual([]);
      expect(sut.creditBalance()).toBe(0n);
      expect(sut.version()).toBe(4);
      expect(
        sut
          .entries()
          .slice(3)
          .map((entry) => [
            entry.action,
            entry.version,
            entry.reason,
            entry.amount,
            entry.receiptReference,
          ]),
      ).toEqual([
        ['return-cheque', 4, 'برگشت خورد', null, 'chq-1'],
        ['undo-allocation', 4, 'برگشت خورد', 5_000_000n, 'chq-1'],
        ['undo-credit-move', 4, 'برگشت خورد', 3_000_000n, 'chq-1'],
      ]);
      expect(sut.settlements().map((each) => each.undo)).toEqual([
        expect.objectContaining({
          reason: 'برگشت خورد',
          version: 4,
          at: LATER,
        }),
        expect.objectContaining({
          reason: 'برگشت خورد',
          version: 4,
          at: LATER,
        }),
      ]);
    });

    it('records one event of a return: the cheque, each allocation undone and the credit moved back', () => {
      const sut = used();

      returnToUnpaid(sut, cheque());

      expect(sut.releaseEvents()).toEqual([
        new ChequeReturnedToUnpaid(
          CODE,
          'مهندس پور جعفری',
          'برگشت خورد',
          { reference: 'chq-1', label: 'چک 594227', description: null },
          [
            {
              source: { document: 'proforma', reference: 'ref-1' },
              documentNumber: '1405090801',
              title: 'پیش‌پرداخت',
              amount: '5000000',
            },
          ],
          '3000000',
        ),
      ]);
    });

    it('records no credit moved back when the cheque brought none, and leaves other receipts’ settlements', () => {
      const { account: sut } = allocated('chq-1');
      sut.allocate(
        sut.version(),
        'chq-1',
        cheque(IN_HAND),
        [row(5_000_000n, INSTALMENT)],
        context(),
      );
      sut.releaseEvents();

      returnToUnpaid(sut, cheque(), 'برگشت خورد', 4);

      expect(
        sut.activeSettlements().map((each) => each.receiptReference),
      ).toEqual(['rcp-520-1']);
      const [event] = sut.releaseEvents() as ChequeReturnedToUnpaid[];
      expect(event.creditMovedBack).toBeNull();
    });

    it('changes nothing when credit the cheque brought was spent', () => {
      const sut = used();
      sut.spendCredit(sut.version(), [row(1_000_000n, INSTALMENT)], context());
      sut.releaseEvents();
      const before = snapshot(sut);

      expect(() => returnToUnpaid(sut, cheque(), 'برگشت خورد', 4)).toThrow(
        CreditAlreadySpent,
      );

      expect(snapshot(sut)).toEqual(before);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('weighs the cheque’s credit moves together against the balance, not one by one', () => {
      const sut = salesAccount('chq-1');
      sut.moveToCredit(
        sut.version(),
        'chq-1',
        cheque(IN_HAND),
        3_000_000n,
        context(),
      );
      sut.moveToCredit(
        sut.version(),
        'chq-1',
        cheque(IN_HAND),
        3_000_000n,
        context(),
      );
      sut.spendCredit(sut.version(), [row(2_000_000n)], context());

      expect(() => returnToUnpaid(sut, cheque(), 'برگشت خورد', 4)).toThrow(
        CreditAlreadySpent,
      );
    });

    it('awaits collection for one bounce only', () => {
      const sut = used();
      const settled = sut.activeSettlements();

      awaitCollection(sut, cheque());

      expect(sut.isAwaiting('chq-1', 'mv-3')).toBe(true);
      expect(sut.isAwaiting('chq-1', 'mv-7')).toBe(false);
      expect(sut.isAwaiting('chq-2', 'mv-3')).toBe(false);
      expect(sut.activeSettlements()).toEqual(settled);
      expect(() => awaitCollection(sut, cheque(), 'دوباره', 4)).toThrow(
        ChequeAlreadyAwaiting,
      );
      awaitCollection(sut, cheque(bouncedBy('mv-7')), 'دوباره', 4);
      expect(sut.isAwaiting('chq-1', 'mv-7')).toBe(true);
      expect(sut.version()).toBe(5);
    });

    it('records a wait in the history and as one event', () => {
      const sut = used();

      awaitCollection(sut, cheque());

      const entry = sut.entries().at(-1);
      expect([
        entry?.action,
        entry?.version,
        entry?.reason,
        entry?.amount,
      ]).toEqual(['await-cheque', 4, 'دوباره واگذار می‌شود', null]);
      expect(sut.releaseEvents()).toEqual([
        new ChequeAwaitingCollection(
          CODE,
          'مهندس پور جعفری',
          'دوباره واگذار می‌شود',
          { reference: 'chq-1', label: 'چک 594227', description: null },
        ),
      ]);
    });

    it('may return to unpaid a cheque already awaiting', () => {
      const sut = used();
      awaitCollection(sut, cheque());

      returnToUnpaid(sut, cheque(), 'برگشت خورد', 4);

      expect(sut.activeSettlements()).toEqual([]);
    });

    it('tells the waits made since it was loaded', () => {
      const first = used();
      awaitCollection(first, cheque());
      const sut = CustomerAccount.fromPersistence({
        detailCode: CODE,
        openingCredit: 0n,
        version: 4,
        settlements: first.settlements(),
        triageDecisions: first.triageDecisions(),
        chequeWaits: first.chequeWaits(),
        entries: first.entries(),
      });

      awaitCollection(sut, cheque(bouncedBy('mv-7')), 'دوباره', 4);

      expect(sut.isAwaiting('chq-1', 'mv-3')).toBe(true);
      expect(
        sut.chequeWaitsSinceLoad().map((each) => each.bounceReference),
      ).toEqual(['mv-7']);
    });

    describe.each(DECISIONS)('%s', (_, decide) => {
      it.each<[string, Receipt]>([
        ['a cheque that did not bounce', cheque(IN_HAND)],
        [
          'a cheque cashed after its bounce',
          cheque({ state: 'cashed', bounce: null }),
        ],
        ['a cash receipt', receipt()],
      ])('refuses %s', (_name, held) => {
        const sut = used();
        const before = snapshot(sut);

        expect(() => decide(sut, held)).toThrow(ChequeNotBounced);
        expect(snapshot(sut)).toEqual(before);
      });

      it('refuses a cheque nothing is active from', () => {
        const sut = used();
        returnToUnpaid(sut, cheque());

        expect(() => decide(sut, cheque(), 'دلیل', 4)).toThrow(
          BouncedChequeUnused,
        );
      });

      it('refuses a missing reason, changing nothing', () => {
        const sut = used();
        const before = snapshot(sut);

        expect(() => decide(sut, cheque(), '  ')).toThrow(ReasonRequired);
        expect(snapshot(sut)).toEqual(before);
      });

      it('refuses a stale version', () => {
        const sut = used();

        expect(() => decide(sut, cheque(), 'دلیل', 1)).toThrow(
          CustomerAccountChanged,
        );
      });

      it('refuses a cheque the sales data does not hold as this customer’s', () => {
        const other = {
          ...cheque(),
          customer: { detailCode: OTHER_CODE, name: 'دیگری' },
        };

        expect(() => decide(used(), null)).toThrow(ReceiptNotFound);
        expect(() => decide(used(), other)).toThrow(ReceiptNotFound);
      });
    });

    it('refuses to allocate a bounced cheque or move it to credit, before looking at the rows', () => {
      const sut = salesAccount('chq-1');

      expect(() =>
        sut.allocate(sut.version(), 'chq-1', cheque(), [row(0n)], context()),
      ).toThrow(ChequeIsBounced);
      expect(() =>
        sut.moveToCredit(sut.version(), 'chq-1', cheque(), 0n, context()),
      ).toThrow(ChequeIsBounced);
    });

    it('allows a cheque cashed after its bounce to be allocated', () => {
      const sut = salesAccount('chq-1');

      sut.allocate(
        sut.version(),
        'chq-1',
        cheque({ state: 'cashed', bounce: null }),
        [row(8_000_000n)],
        context(),
      );

      expect(sut.activeSettlements()).toHaveLength(1);
    });

    it('reads nothing unallocated of a bounced cheque, keeping what is used', () => {
      const { account } = allocated();

      expect(account.receiptAmounts('rcp-520-1', 30_000_000n, true)).toEqual({
        allocated: 13_000_000n,
        toCredit: 0n,
        unallocated: 0n,
      });
    });

    it('tells what a return concerns: the cheque and the obligations its allocations settle', () => {
      expect(used().concernedByReturnOf('chq-1')).toEqual({
        receipts: ['chq-1'],
        obligations: [
          {
            source: { document: 'proforma', reference: 'ref-1' },
            obligationId: 'ob-prepayment',
          },
        ],
      });
    });
  });

  describe('what it hands out', () => {
    it('hands out frozen copies of its settlements and triage decisions, which change nothing of it', () => {
      const { account } = allocated();
      const [settlement] = account.settlements();
      const [decision] = account.triageDecisions();

      expect(Object.isFrozen(settlement)).toBe(true);
      expect(Object.isFrozen(decision)).toBe(true);
      expect('markUndone' in settlement).toBe(false);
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
          {
            source: { document: 'proforma', reference: 'ref-1' },
            obligationId: 'ob-prepayment',
          },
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

  describe('an invoice’s own obligations (area 3b)', () => {
    /** «قسط 1» of invoice 10800, 20,000,000, as a write finds it. */
    const INVOICE_INSTALMENT: Partial<SettleableObligation> = {
      source: { document: 'invoice', reference: 'inv-10800' },
      documentNumber: '10800',
      obligationId: 'ob-invoice-1',
      title: 'قسط 1 فاکتور 10800',
    };

    it('are settled by an allocation and by credit', () => {
      const sut = salesAccount();

      sut.allocate(
        sut.version(),
        'rcp-520-1',
        receipt(),
        [row(13_000_000n, INVOICE_INSTALMENT)],
        context(),
      );
      sut.moveToCredit(
        sut.version(),
        'rcp-520-1',
        receipt(),
        5_000_000n,
        context(),
      );
      sut.spendCredit(
        sut.version(),
        [row(2_000_000n, { ...INVOICE_INSTALMENT, settled: settledBy(sut) })],
        context(),
      );

      expect(
        sut.settledOn({
          source: { document: 'invoice', reference: 'inv-10800' },
          obligationId: 'ob-invoice-1',
        }),
      ).toBe(15_000_000n);
      const [allocation] = sut.releaseEvents() as ReceiptAllocated[];
      expect(allocation.allocations).toEqual([
        {
          source: { document: 'invoice', reference: 'inv-10800' },
          documentNumber: '10800',
          title: 'قسط 1 فاکتور 10800',
          amount: '13000000',
        },
      ]);
    });

    it('are settled with a pro-forma’s in one write', () => {
      const sut = salesAccount();

      sut.allocate(
        sut.version(),
        'rcp-520-1',
        receipt(),
        [row(13_000_000n), row(17_000_000n, INVOICE_INSTALMENT)],
        context(),
      );

      expect(sut.version()).toBe(2);
      expect(
        sut
          .activeSettlements()
          .map(({ obligation, amount }) => [obligation?.source, amount]),
      ).toEqual([
        [{ document: 'proforma', reference: 'ref-1' }, 13_000_000n],
        [{ document: 'invoice', reference: 'inv-10800' }, 17_000_000n],
      ]);
    });

    it('are never taken for a pro-forma’s of the same reference and id', () => {
      const sut = salesAccount();
      sut.allocate(sut.version(), 'rcp-520-1', receipt(), [row(1n)], context());

      expect(
        sut.settledOn({
          source: { document: 'invoice', reference: 'ref-1' },
          obligationId: 'ob-prepayment',
        }),
      ).toBe(0n);
    });

    const source = { document: 'invoice', reference: 'inv-10800' } as const;
    it.each<[string, SettlementRow, new (...args: never[]) => Error]>([
      [
        'an invoice not in the sales data',
        rowFor({ found: 'no-document', source, obligationId: 'x' }, 1n),
        SalesInvoiceNotFound,
      ],
      [
        'an obligation its agreement lacks',
        rowFor({ found: 'no-obligation', source, obligationId: 'x' }, 1n),
        InvoiceObligationNotFound,
      ],
      [
        'an invoice of another customer',
        row(1n, { ...INVOICE_INSTALMENT, customerDetailCode: OTHER_CODE }),
        ObligationOfAnotherCustomer,
      ],
      [
        'an invoice of a customer with no detail code',
        row(1n, { ...INVOICE_INSTALMENT, customerDetailCode: null }),
        ObligationOfAnotherCustomer,
      ],
      [
        'an obligation that is out',
        row(1n, { ...INVOICE_INSTALMENT, active: false }),
        ObligationNotFirm,
      ],
      [
        'an invoice settled from another account',
        row(1n, {
          ...INVOICE_INSTALMENT,
          settled: settledFrom(OTHER_CODE, 1n),
        }),
        InvoiceSettledFromAnotherAccount,
      ],
      [
        'more than it still owes',
        row(20_000_001n, INVOICE_INSTALMENT),
        ObligationAmountExceeded,
      ],
    ])('refuse %s, changing nothing', (_, refused, exception) => {
      const sut = salesAccount();
      const before = snapshot(sut);

      expect(() =>
        sut.allocate(
          sut.version(),
          'rcp-520-1',
          receipt(),
          [refused],
          context(),
        ),
      ).toThrow(exception);
      expect(snapshot(sut)).toEqual(before);
    });
  });
});
