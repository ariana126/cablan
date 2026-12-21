import { Identity } from '@framework/domain';

import { SettlementRowRequest } from '../account-write';

/** A spend of the customer's credit on obligations (area 4, design R4), by the signed-in user: one or more rows. */
export class SpendCreditCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly rows: readonly SettlementRowRequest[],
    public readonly actorId: Identity,
  ) {}
}
