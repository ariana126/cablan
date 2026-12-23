import { releaseUnused, settlementsToFree } from './proforma-ending';
import { ActiveSettlement, SettledObligations } from './settled-obligations';

const M = 1_000_000n;

describe('releaseUnused', () => {
  it.each([
    ['partly paid', 20n * M, 14n * M],
    ['unpaid', 0n, 0n],
    ['fully paid', 30n * M, 24n * M],
  ])(
    'releases what no invoice used of a prepayment %s, its unpaid part first',
    (_, settled, freed) => {
      expect(
        releaseUnused(
          [{ obligationId: 'p1', amount: 30n * M, settled }],
          6n * M,
        ),
      ).toEqual([{ obligationId: 'p1', released: 24n * M, freed }]);
    },
  );

  it('releases every unpaid part before any paid one', () => {
    expect(
      releaseUnused(
        [
          { obligationId: 'p1', amount: 10n * M, settled: 0n },
          { obligationId: 'p2', amount: 20n * M, settled: 20n * M },
        ],
        6n * M,
      ),
    ).toEqual([
      { obligationId: 'p1', released: 10n * M, freed: 0n },
      { obligationId: 'p2', released: 14n * M, freed: 14n * M },
    ]);
  });

  it('goes from the last prepayment backwards, answering in term order', () => {
    expect(
      releaseUnused(
        [
          { obligationId: 'p1', amount: 10n * M, settled: 0n },
          { obligationId: 'p2', amount: 20n * M, settled: 0n },
        ],
        6n * M,
      ),
    ).toEqual([
      { obligationId: 'p1', released: 4n * M, freed: 0n },
      { obligationId: 'p2', released: 20n * M, freed: 0n },
    ]);
  });

  it.each([30n * M, 31n * M])(
    'releases nothing once invoices used the whole of it (%s)',
    (used) => {
      expect(
        releaseUnused(
          [{ obligationId: 'p1', amount: 30n * M, settled: 30n * M }],
          used,
        ),
      ).toEqual([]);
    },
  );
});

function settlement(
  id: string,
  kind: ActiveSettlement['kind'],
  amount: bigint,
  day: number,
  obligationId = 'p1',
): ActiveSettlement {
  return {
    id,
    kind,
    accountDetailCode: '02/1/002',
    source: { document: 'proforma', reference: 'ref-1' },
    obligationId,
    amount,
    receiptReference: kind === 'allocation' ? `rcp-${id}` : null,
    awaitedBounces: [],
    returnDecisionId: kind === 'return' ? 'decision-1' : null,
    at: new Date(Date.UTC(2026, 11, day)),
  };
}

function freed(
  rows: { obligationId: string; freed: bigint }[],
  settlements: ActiveSettlement[],
) {
  return settlementsToFree(rows, SettledObligations.underLock(settlements)).map(
    (each) => [each.settlement.id, each.freed],
  );
}

describe('settlementsToFree', () => {
  it('frees the newest payment first, the last one only in part', () => {
    expect(
      freed(
        [{ obligationId: 'p1', freed: 14n * M }],
        [
          settlement('allocation', 'allocation', 12n * M, 1),
          settlement('spend', 'credit-spend', 8n * M, 2),
        ],
      ),
    ).toEqual([
      ['spend', 8n * M],
      ['allocation', 6n * M],
    ]);
  });

  it('takes the later of two payments made at one instant as the newer', () => {
    expect(
      freed(
        [{ obligationId: 'p1', freed: 5n * M }],
        [
          settlement('first', 'allocation', 5n * M, 1),
          settlement('second', 'allocation', 5n * M, 1),
        ],
      ),
    ).toEqual([['second', 5n * M]]);
  });

  it('frees each obligation’s own payments only, newest first over them all', () => {
    expect(
      freed(
        [
          { obligationId: 'p1', freed: 2n * M },
          { obligationId: 'p2', freed: 3n * M },
        ],
        [
          settlement('on-1', 'allocation', 5n * M, 1, 'p1'),
          settlement('on-2', 'allocation', 5n * M, 2, 'p2'),
          settlement('on-3', 'allocation', 5n * M, 3, 'p3'),
        ],
      ),
    ).toEqual([
      ['on-2', 3n * M],
      ['on-1', 2n * M],
    ]);
  });

  it('never frees what a return took off, nor what was released', () => {
    const settlements = [
      settlement('allocation', 'allocation', 5n * M, 1),
      settlement('return', 'return', 5n * M, 2),
      settlement('release', 'release', 5n * M, 3),
    ];

    expect(freed([{ obligationId: 'p1', freed: 5n * M }], settlements)).toEqual(
      [['allocation', 5n * M]],
    );
    expect(() =>
      freed([{ obligationId: 'p1', freed: 6n * M }], settlements),
    ).toThrow(/1000000 Rials/);
  });
});
