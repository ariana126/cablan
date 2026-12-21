import { accountFlags, customerMismatch, receiptFlags } from './account-flags';
import { ActiveSettlement } from './settled-obligations';

const UNUSED = { allocated: 0n, toCredit: 0n, unallocated: 30_000_000n };
const USED = {
  allocated: 13_000_000n,
  toCredit: 2_000_000n,
  unallocated: 15_000_000n,
};

describe('receiptFlags', () => {
  it('flags nothing on a receipt held as the customer’s with room for what is used', () => {
    expect(
      receiptFlags({ amount: 30_000_000n, chequeMismatch: false }, USED),
    ).toEqual([]);
  });

  it('flags a line kept for a cheque mismatch', () => {
    expect(receiptFlags({ amount: 1n, chequeMismatch: true }, UNUSED)).toEqual([
      'cheque-mismatch',
    ]);
  });

  it('flags a receipt mismatch when the sales data no longer holds a used receipt as the customer’s', () => {
    expect(receiptFlags(null, USED)).toEqual(['receipt-mismatch']);
  });

  it('flags a receipt mismatch when its amount fell below what is used', () => {
    expect(
      receiptFlags({ amount: 14_999_999n, chequeMismatch: true }, USED),
    ).toEqual(['cheque-mismatch', 'receipt-mismatch']);
  });

  it('flags no receipt mismatch on an unused receipt the sales data no longer holds', () => {
    expect(receiptFlags(null, UNUSED)).toEqual([]);
  });
});

describe('accountFlags', () => {
  it('lists the flags in the contract’s order', () => {
    expect(
      accountFlags({
        customerMismatch: true,
        receiptMismatch: true,
        chequeMismatch: true,
        unallocatedReceipt: true,
      }),
    ).toEqual([
      'unallocated-receipt',
      'cheque-mismatch',
      'receipt-mismatch',
      'customer-mismatch',
    ]);
    expect(
      accountFlags({
        customerMismatch: false,
        receiptMismatch: false,
        chequeMismatch: false,
        unallocatedReceipt: false,
      }),
    ).toEqual([]);
  });
});

function settlement(accountDetailCode: string): ActiveSettlement {
  return {
    id: 's-1',
    kind: 'allocation',
    accountDetailCode,
    proformaReference: 'ref-1',
    obligationId: 'ob-1',
    amount: 1n,
    receiptReference: 'rcp-1',
    at: new Date('2026-12-15T06:30:00.000Z'),
  };
}

function customerNow(code: string | null) {
  return () => code;
}

describe('customerMismatch', () => {
  it('holds for the account that settled a pro-forma now another customer’s', () => {
    expect(
      customerMismatch(
        '02/5/620',
        [settlement('02/5/620')],
        customerNow('02/1/002'),
      ),
    ).toBe(true);
  });

  it('holds for the pro-forma’s customer now, settled from another account', () => {
    expect(
      customerMismatch(
        '02/1/002',
        [settlement('02/5/620')],
        customerNow('02/1/002'),
      ),
    ).toBe(true);
  });

  it('holds when the pro-forma has no customer now', () => {
    expect(
      customerMismatch('02/5/620', [settlement('02/5/620')], customerNow(null)),
    ).toBe(true);
  });

  it('does not hold for a settlement from the customer’s own account, nor for an account it does not concern', () => {
    expect(
      customerMismatch(
        '02/1/002',
        [settlement('02/1/002')],
        customerNow('02/1/002'),
      ),
    ).toBe(false);
    expect(
      customerMismatch(
        '02/9/900',
        [settlement('02/5/620')],
        customerNow('02/1/002'),
      ),
    ).toBe(false);
  });
});
