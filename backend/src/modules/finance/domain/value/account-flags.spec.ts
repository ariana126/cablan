import {
  accountFlags,
  bouncedChequeFlag,
  customerMismatch,
  receiptFlags,
} from './account-flags';
import { CalendarDate } from './calendar-date.vo';
import { ChequeBounce } from './cheque-standing';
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
      receiptFlags({ amount: 30_000_000n, chequeMismatch: false }, USED, null),
    ).toEqual([]);
  });

  it('flags a line kept for a cheque mismatch', () => {
    expect(
      receiptFlags({ amount: 1n, chequeMismatch: true }, UNUSED, null),
    ).toEqual(['cheque-mismatch']);
  });

  it('flags a receipt mismatch when the sales data no longer holds a used receipt as the customer’s', () => {
    expect(receiptFlags(null, USED, null)).toEqual(['receipt-mismatch']);
  });

  it('flags a receipt mismatch when its amount fell below what is used', () => {
    expect(
      receiptFlags({ amount: 14_999_999n, chequeMismatch: true }, USED, null),
    ).toEqual(['cheque-mismatch', 'receipt-mismatch']);
  });

  it('flags no receipt mismatch on an unused receipt the sales data no longer holds', () => {
    expect(receiptFlags(null, UNUSED, null)).toEqual([]);
  });
});

describe('receiptFlags of a bounced cheque (area 5)', () => {
  it('flags the bounce last', () => {
    expect(
      receiptFlags(
        { amount: 14_999_999n, chequeMismatch: false },
        USED,
        'bounced-cheque-awaiting',
      ),
    ).toEqual(['receipt-mismatch', 'bounced-cheque-awaiting']);
  });
});

describe('bouncedChequeFlag (area 5, design §5.3)', () => {
  const BOUNCE: ChequeBounce = {
    reference: 'mv-7',
    on: CalendarDate.fromString('2026-12-20'),
  };

  it.each<[string, ChequeBounce | null, bigint, string[], string | null]>([
    ['no bounce in force', null, 5n, [], null],
    ['nothing used of the cheque', BOUNCE, 0n, [], null],
    ['no decision for the bounce', BOUNCE, 5n, [], 'bounced-cheque'],
    ['awaiting collection', BOUNCE, 5n, ['mv-7'], 'bounced-cheque-awaiting'],
    ['only an earlier bounce awaited', BOUNCE, 5n, ['mv-3'], 'bounced-cheque'],
  ])('reads %s', (_, bounce, used, awaited, flag) => {
    expect(bouncedChequeFlag(bounce, used, awaited)).toBe(flag);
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
        bouncedCheques: ['bounced-cheque-awaiting', 'bounced-cheque'],
        returns: ['return-before-start', 'return-mismatch', 'undecided-return'],
      }),
    ).toEqual([
      'unallocated-receipt',
      'cheque-mismatch',
      'receipt-mismatch',
      'customer-mismatch',
      'bounced-cheque',
      'bounced-cheque-awaiting',
      'undecided-return',
      'return-mismatch',
      'return-before-start',
    ]);
    expect(
      accountFlags({
        customerMismatch: false,
        receiptMismatch: false,
        chequeMismatch: false,
        unallocatedReceipt: false,
        bouncedCheques: [],
        returns: [],
      }),
    ).toEqual([]);
  });
});

function settlement(accountDetailCode: string): ActiveSettlement {
  return {
    id: 's-1',
    kind: 'allocation',
    accountDetailCode,
    source: { document: 'proforma', reference: 'ref-1' },
    obligationId: 'ob-1',
    amount: 1n,
    receiptReference: 'rcp-1',
    awaitedBounces: [],
    returnDecisionId: null,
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
