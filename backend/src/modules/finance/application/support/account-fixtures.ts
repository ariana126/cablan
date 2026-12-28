import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeStanding } from '@finance/domain/value/cheque-standing';
import { Obligation } from '@finance/domain/value/obligation';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

// Area 4's handler specs share area 3's pro-forma 1405090801 of «الکتریک
// پارس» (02/1/002, `conversion-fixtures.ts`) and the design's receipts.

export const CUSTOMER_CODE = '02/1/002';
export const CUSTOMER_NAME = 'الکتریک پارس';
export const PROFORMA_SOURCE: ObligationSource = {
  document: 'proforma',
  reference: 'ref-1',
};

/** A deposit of the customer in voucher `voucher`, 1405/09/24 unless said. */
export function deposit(
  voucher: string,
  amount: bigint,
  overrides: Partial<Receipt> = {},
): Receipt {
  return {
    reference: `rcp-${voucher}-1`,
    kind: 'cash',
    customer: { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME },
    date: CalendarDate.fromString('2026-12-15'),
    voucherNumber: voucher,
    lineInVoucher: null,
    description: 'واریز به ملی 6007',
    cheque: null,
    amount,
    chequeMismatch: false,
    ...overrides,
  };
}

/** A split cheque of the customer, received in voucher `voucher`, in hand unless said. */
export function cheque(
  voucher: string,
  number: string,
  amount: bigint,
  overrides: Partial<Receipt> = {},
): Receipt {
  return deposit(voucher, amount, {
    reference: `chq-${voucher}-${number}`,
    kind: 'cheque',
    description: null,
    cheque: {
      number,
      bank: 'ملت',
      dueDate: CalendarDate.fromString('2026-10-18'),
      standing: { state: 'in-hand', bounce: null },
    },
    ...overrides,
  });
}

/** `receipt`, a split cheque, with `standing` instead. */
export function standingAt(
  receipt: Receipt,
  standing: ChequeStanding,
): Receipt {
  return { ...receipt, cheque: { ...receipt.cheque!, standing } };
}

/** `receipt`, a split cheque, bounced on `on` by the move `bounceReference`. */
export function bounced(
  receipt: Receipt,
  bounceReference = 'mv-3',
  on = '2026-12-23',
): Receipt {
  return standingAt(receipt, {
    state: 'bounced',
    bounce: { reference: bounceReference, on: CalendarDate.fromString(on) },
  });
}

/**
 * `account` after the treasurer allocated each receipt of `references` to
 * sales, one write each, events released: what any settlement from a receipt
 * starts from.
 */
export function allocatedToSales(
  account: CustomerAccount,
  ...references: string[]
): CustomerAccount {
  for (const reference of references) {
    account.allocateToSales(
      account.version(),
      reference,
      deposit('520', 1n, {
        reference,
        customer: { detailCode: account.detailCode(), name: CUSTOMER_NAME },
      }),
      null,
      {
        by: { userId: 'user-9', name: 'محمد' },
        at: new Date('2026-12-15T06:30:00.000Z'),
        customerName: CUSTOMER_NAME,
      },
    );
  }
  account.releaseEvents();
  return account;
}

/**
 * The account of `detailCode` with `amount` of `receipt` allocated to
 * `obligation` of `source` (version 2: the receipt was allocated to sales
 * first), events released — as if
 * that customer settled it when the document was theirs.
 */
export function accountSettling(
  obligation: Obligation,
  amount: bigint,
  at: Date,
  detailCode = CUSTOMER_CODE,
  source: ObligationSource = PROFORMA_SOURCE,
  receipt: Receipt = deposit('520', amount),
): CustomerAccount {
  const account = allocatedToSales(
    CustomerAccount.opened(detailCode),
    receipt.reference,
  );
  account.allocate(
    1,
    receipt.reference,
    { ...receipt, customer: { ...receipt.customer, detailCode } },
    [
      {
        target: {
          found: 'obligation',
          obligation: {
            source,
            documentNumber: '1405090801',
            obligationId: obligation.id.asString(),
            title: obligation.termTitle,
            kind: 'firm',
            active: true,
            amount: obligation.amount,
            customerDetailCode: detailCode,
            settled: SettledObligations.none(),
          },
        },
        amount,
      },
    ],
    {
      by: { userId: 'user-0', name: 'یاشار' },
      at,
      customerName: CUSTOMER_NAME,
    },
  );
  account.releaseEvents();
  return account;
}

/**
 * The customer's account that moved the whole of `receipt` to credit and
 * spent it on `obligation` of `ref-1` (version 3), events released.
 */
export function accountSpendingCreditOf(
  receipt: Receipt,
  obligation: Obligation,
  at: Date,
): CustomerAccount {
  const account = allocatedToSales(
    CustomerAccount.opened(CUSTOMER_CODE),
    receipt.reference,
  );
  const context = {
    by: { userId: 'user-0', name: 'یاشار' },
    at,
    customerName: CUSTOMER_NAME,
  };
  account.moveToCredit(1, receipt.reference, receipt, receipt.amount, context);
  account.spendCredit(
    2,
    [
      {
        target: {
          found: 'obligation',
          obligation: {
            source: PROFORMA_SOURCE,
            documentNumber: '1405090801',
            obligationId: obligation.id.asString(),
            title: obligation.termTitle,
            kind: 'firm',
            active: true,
            amount: obligation.amount,
            customerDetailCode: CUSTOMER_CODE,
            settled: SettledObligations.none(),
          },
        },
        amount: receipt.amount,
      },
    ],
    context,
  );
  account.releaseEvents();
  return account;
}

/** The active firm prepayment of a record approved with the BRD's terms. */
export function prepaymentOf(record: {
  obligations(): readonly Obligation[];
}): Obligation {
  return record
    .obligations()
    .find((each) => each.isActive() && each.termTitle === 'پیش‌پرداخت')!;
}

/**
 * Records on `account` itself one opening obligation per row, in one write
 * made on 2026-12-03, releases its events and returns that same account.
 */
export function owingFromBefore(
  account: CustomerAccount,
  ...rows: readonly { amount: bigint; dueDate: string }[]
): CustomerAccount {
  account.recordOpeningObligations(
    account.version(),
    rows.map(({ amount, dueDate }) => ({
      amount,
      dueDate: CalendarDate.fromString(dueDate),
    })),
    'بابت حساب قبلی',
    {
      by: { userId: 'u', name: 'یاشار' },
      at: new Date('2026-12-03T06:30:00.000Z'),
      customerName: CUSTOMER_NAME,
    },
  );
  account.releaseEvents();
  return account;
}
