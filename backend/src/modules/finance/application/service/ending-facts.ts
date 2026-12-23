import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { EndingFacts } from '@finance/domain/value/proforma-ending';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

/** What ending `proforma` is worked out from (area 7b), as the sales data has it now: a page and a write read it the same way. */
export function endingFactsOf(
  proforma: ProformaSummary,
  linked: readonly LinkedInvoice[],
  settled: SettledObligations,
  receipts: readonly Receipt[],
): EndingFacts {
  return {
    linked,
    settled,
    detailCode: proforma.customer?.detailCode ?? null,
    bouncedReceipts: new Set(
      receipts
        .filter((receipt) => bounceOf(receipt) !== null)
        .map((receipt) => receipt.reference),
    ),
  };
}
