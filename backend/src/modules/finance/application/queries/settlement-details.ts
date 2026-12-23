import { stillOwed } from '@finance/domain/value/account-amounts';
import { Obligation } from '@finance/domain/value/obligation';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { ObligationSettlementDetail } from './proforma.read-model';
import { receiptReference } from './receipt-references';

/** Each of these firm obligations' settled and still-owed amounts and its settlements (area 4, design §5.2), by its id. */
export function settlementDetails(
  obligations: readonly Obligation[],
  settled: SettledObligations,
  receipts: readonly Receipt[],
  returnNumberOf: (returnDecisionId: string) => string | null,
): Map<string, ObligationSettlementDetail> {
  return new Map(
    obligations.map((obligation) => {
      const id = obligation.id.asString();
      const amount = settled.settledOn(id);
      return [
        id,
        {
          settled: amount,
          stillOwed: stillOwed(obligation.amount, amount),
          settlements: settled.on(id).map((settlement) => ({
            id: settlement.id,
            kind: settlement.kind,
            amount: settlement.amount,
            accountDetailCode: settlement.accountDetailCode,
            receipt:
              settlement.receiptReference === null
                ? null
                : receiptReference(settlement.receiptReference, receipts),
            returnNumber:
              settlement.returnDecisionId === null
                ? null
                : returnNumberOf(settlement.returnDecisionId),
          })),
        },
      ];
    }),
  );
}
