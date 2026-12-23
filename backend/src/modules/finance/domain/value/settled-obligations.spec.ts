import { ActiveSettlement, SettledObligations } from './settled-obligations';

function settlement(
  id: string,
  kind: ActiveSettlement['kind'],
  amount: bigint,
): ActiveSettlement {
  return {
    id,
    kind,
    accountDetailCode: '02/1/002',
    source: { document: 'proforma', reference: 'ref-1' },
    obligationId: 'p1',
    amount,
    receiptReference: kind === 'allocation' ? 'rcp-1' : null,
    awaitedBounces: [],
    returnDecisionId: null,
    at: new Date('2026-12-01T06:30:00.000Z'),
  };
}

const BOTH = [
  settlement('paid', 'allocation', 6_000_000n),
  settlement('released', 'release', 24_000_000n),
];

describe('SettledObligations', () => {
  it('counts a release as settled, and tells how much of it was released', () => {
    const sut = SettledObligations.of(BOTH);

    expect(sut.settledOn('p1')).toBe(30_000_000n);
    expect(sut.releasedOn('p1')).toBe(24_000_000n);
    expect(sut.releasedOn('p2')).toBe(0n);
  });

  it.each([
    ['under the lock', SettledObligations.underLock(BOTH), true],
    ['without it', SettledObligations.of(BOTH), false],
  ])('leaves out the settlements named, still read %s', (_, all, locked) => {
    const sut = all.without(new Set(['paid']));

    expect(sut.list().map((each) => each.id)).toEqual(['released']);
    expect(sut.readUnderLock).toBe(locked);
  });
});
