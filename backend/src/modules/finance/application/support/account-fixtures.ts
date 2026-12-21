import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Obligation } from '@finance/domain/value/obligation';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

// Area 4's handler specs share area 3's pro-forma 1405090801 of «الکتریک
// پارس» (02/1/002, `conversion-fixtures.ts`) and the design's receipts.

export const CUSTOMER_CODE = '02/1/002';
export const CUSTOMER_NAME = 'الکتریک پارس';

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

/** A split cheque of the customer, received in voucher `voucher`. */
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
    },
    ...overrides,
  });
}

/**
 * The account of `detailCode` with `amount` of `receipt` allocated to
 * `obligation` of `proformaReference` (version 1), events released — as if
 * that customer settled it when the pro-forma was theirs.
 */
export function accountSettling(
  obligation: Obligation,
  amount: bigint,
  at: Date,
  detailCode = CUSTOMER_CODE,
  proformaReference = 'ref-1',
  receipt: Receipt = deposit('520', amount),
): CustomerAccount {
  const account = CustomerAccount.opened(detailCode);
  account.allocate(
    0,
    receipt.reference,
    { ...receipt, customer: { ...receipt.customer, detailCode } },
    [
      {
        target: {
          found: 'obligation',
          obligation: {
            proformaReference,
            proformaNumber: '1405090801',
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

/** The active firm prepayment of a record approved with the BRD's terms. */
export function prepaymentOf(record: {
  obligations(): readonly Obligation[];
}): Obligation {
  return record
    .obligations()
    .find((each) => each.isActive() && each.termTitle === 'پیش‌پرداخت')!;
}
