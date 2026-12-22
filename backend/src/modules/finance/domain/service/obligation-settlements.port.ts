import { ObligationSource } from '../value/account-amounts';
import { ActiveSettlement } from '../value/settled-obligations';

/**
 * What the customer accounts have settled of pro-formas' and invoices' obligations (area
 * 4, design §5.7, §7: "the agreement asks through a port how much of each
 * obligation is settled"). Read on the write's transaction, so a write
 * holding the customer's lock sees every settlement committed before it.
 */
export abstract class ObligationSettlements {
  /**
   * Every active allocation and credit spend on an obligation of these
   * documents, from any customer account, in no particular order; `[]` for
   * none asked.
   */
  abstract activeOn(
    sources: readonly ObligationSource[],
  ): Promise<ActiveSettlement[]>;
}
