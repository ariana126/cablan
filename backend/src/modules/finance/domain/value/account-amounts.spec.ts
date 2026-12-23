import {
  CountedSettlement,
  creditBalance,
  obligationSettled,
  receiptAmounts,
  SettledObligationRef,
  stillOwed,
} from './account-amounts';

const OBLIGATION: SettledObligationRef = {
  source: { document: 'proforma', reference: 'ref-1' },
  obligationId: 'ob-1',
};
const OTHER_OBLIGATION: SettledObligationRef = {
  source: { document: 'proforma', reference: 'ref-1' },
  obligationId: 'ob-2',
};

function allocation(
  amount: bigint,
  overrides: Partial<CountedSettlement> = {},
): CountedSettlement {
  return {
    kind: 'allocation',
    receiptReference: 'rcp-520-1',
    obligation: OBLIGATION,
    amount,
    active: true,
    ...overrides,
  };
}

function creditMove(
  amount: bigint,
  overrides: Partial<CountedSettlement> = {},
): CountedSettlement {
  return {
    kind: 'credit-move',
    receiptReference: 'rcp-520-1',
    obligation: null,
    amount,
    active: true,
    ...overrides,
  };
}

function creditSpend(
  amount: bigint,
  overrides: Partial<CountedSettlement> = {},
): CountedSettlement {
  return {
    kind: 'credit-spend',
    receiptReference: null,
    obligation: OBLIGATION,
    amount,
    active: true,
    ...overrides,
  };
}

/** What a return decision settles of an obligation (area 7): no receipt. */
function returned(amount: bigint): CountedSettlement {
  return {
    kind: 'return',
    receiptReference: null,
    obligation: OBLIGATION,
    amount,
    active: true,
  };
}

/** The credit a return decision gave (area 7): neither a receipt nor an obligation. */
function returnCredit(
  amount: bigint,
  overrides: Partial<CountedSettlement> = {},
): CountedSettlement {
  return {
    kind: 'return-credit',
    receiptReference: null,
    obligation: null,
    amount,
    active: true,
    ...overrides,
  };
}

describe('receiptAmounts', () => {
  it('sums the active allocations and moves to credit of the receipt, leaving the rest unallocated', () => {
    const settlements = [
      allocation(13_000_000n),
      allocation(4_000_000n, { obligation: OTHER_OBLIGATION }),
      creditMove(2_000_000n),
    ];

    expect(
      receiptAmounts('rcp-520-1', 30_000_000n, settlements, false),
    ).toEqual({
      allocated: 17_000_000n,
      toCredit: 2_000_000n,
      unallocated: 11_000_000n,
    });
  });

  it('leaves out undone settlements and those of other receipts', () => {
    const settlements = [
      allocation(13_000_000n, { active: false }),
      creditMove(2_000_000n, { active: false }),
      allocation(5_000_000n, { receiptReference: 'rcp-514-1' }),
      creditSpend(1_000_000n),
    ];

    expect(
      receiptAmounts('rcp-520-1', 30_000_000n, settlements, false),
    ).toEqual({ allocated: 0n, toCredit: 0n, unallocated: 30_000_000n });
  });

  it('never reads a negative unallocated amount when Nosa lowered the receipt below what is used', () => {
    expect(
      receiptAmounts(
        'rcp-520-1',
        10_000_000n,
        [allocation(13_000_000n)],
        false,
      ),
    ).toEqual({ allocated: 13_000_000n, toCredit: 0n, unallocated: 0n });
  });

  it('reads nothing unallocated for a receipt set aside', () => {
    expect(receiptAmounts('rcp-520-1', 4_305_000n, [], true)).toEqual({
      allocated: 0n,
      toCredit: 0n,
      unallocated: 0n,
    });
  });

  it('reads nothing unallocated for a bounced cheque, keeping what is used', () => {
    expect(
      receiptAmounts(
        'chq-512-594227',
        8_000_000n,
        [allocation(5_000_000n, { receiptReference: 'chq-512-594227' })],
        true,
      ),
    ).toEqual({ allocated: 5_000_000n, toCredit: 0n, unallocated: 0n });
  });

  it('reads nothing unallocated for a receipt Nosa no longer holds, keeping what is used', () => {
    expect(
      receiptAmounts('rcp-520-1', null, [allocation(13_000_000n)], false),
    ).toEqual({ allocated: 13_000_000n, toCredit: 0n, unallocated: 0n });
  });
});

describe('obligationSettled', () => {
  it('sums the active allocations and credit spends on the obligation alone', () => {
    const settlements = [
      allocation(13_000_000n),
      allocation(6_093_750n, { receiptReference: 'chq-512-594227' }),
      creditSpend(12_000_000n),
      creditSpend(9_000_000n, { active: false }),
      allocation(1_000_000n, { obligation: OTHER_OBLIGATION }),
      creditMove(3_000_000n),
    ];

    expect(obligationSettled(OBLIGATION, settlements)).toBe(31_093_750n);
  });

  it('counts what a return took off it, never the credit a return gave', () => {
    expect(
      obligationSettled(OBLIGATION, [
        allocation(1_000_000n),
        returned(7_000_000n),
        returnCredit(6_000_000n),
      ]),
    ).toBe(8_000_000n);
  });
});

describe('stillOwed', () => {
  it('is the amount less what is settled', () => {
    expect(stillOwed(70_000_000n, 49_093_750n)).toBe(20_906_250n);
  });
});

describe('creditBalance', () => {
  it('is the opening credit plus the active moves in less the active spends', () => {
    const settlements = [
      creditMove(12_000_000n),
      creditMove(5_000_000n, { active: false }),
      creditSpend(7_000_000n),
      creditSpend(1_000_000n, { active: false }),
      allocation(30_000_000n),
    ];

    expect(creditBalance(2_000_000n, settlements)).toBe(7_000_000n);
  });

  it('adds the active credit from returns, never what a return took off an obligation', () => {
    expect(
      creditBalance(0n, [
        returnCredit(6_000_000n),
        returnCredit(5_000_000n, { active: false }),
        returned(7_000_000n),
        creditSpend(1_000_000n),
      ]),
    ).toBe(5_000_000n);
  });
});
