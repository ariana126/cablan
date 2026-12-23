import { prepaymentOf } from '@finance/application/support/account-fixtures';
import { approvedWithBrdTerms } from '@finance/application/support/conversion-fixtures';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';

import { settlementDetails } from './settlement-details';

const NOW = new Date('2026-12-20T06:30:00.000Z');

describe('settlementDetails', () => {
  it('counts what closing released as no longer owed, never as paid', () => {
    const prepayment = prepaymentOf(approvedWithBrdTerms(NOW));
    const id = prepayment.id.asString();
    const settlement = (
      kind: ActiveSettlement['kind'],
      amount: bigint,
    ): ActiveSettlement => ({
      id: kind,
      kind,
      accountDetailCode: '02/1/002',
      source: { document: 'proforma', reference: 'ref-1' },
      obligationId: id,
      amount,
      receiptReference: null,
      awaitedBounces: [],
      returnDecisionId: null,
      at: NOW,
    });

    const details = settlementDetails(
      [prepayment],
      SettledObligations.of([
        settlement('credit-spend', 6_000_000n),
        settlement('release', 20_000_000n),
      ]),
      [],
      () => null,
    );

    expect(details.get(id)).toMatchObject({
      settled: 6_000_000n,
      released: 20_000_000n,
      stillOwed: 4_000_000n,
      settlements: [{ id: 'credit-spend' }],
    });
  });
});
